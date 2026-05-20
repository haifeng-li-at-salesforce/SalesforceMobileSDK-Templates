# Todo

## adk-eval: decouple `skipDeployValidation` from the postTest gate

**Repo:** `lgpt-core` (worktree at `.claude/worktrees/mobile-eval`)
**File:** `packages/eval/src/runners/knowledge.eval.ts` ~line 1128

**Problem.** `skipDeployValidation: true` does double duty: it skips the SF
metadata deploy step (intended) AND suppresses any postTest hook
`severity: 'error'` failure from flipping `deployable = false` (unintended).
This is why Android baseline runs log `✗ compile:assembleDebug` from the
gradle build hook but the eval still reports INCONCLUSIVE instead of FAIL.

**Fix.** Drop the `if (!config.skipDeployValidation)` guard around the
`deployable = false` flip:

```ts
const checkErrors = qualityChecks.filter((a) => !a.passed && a.severity === 'error');
if (checkErrors.length > 0) {
  console.error(...);
  deployable = false;          // ← was gated by !skipDeployValidation
}
```

The flag should only gate the SF deploy step (`checkDeployAndBuildFailure`
at ~line 908), which it already does correctly. Hook authors already
control opt-in via `severity` — `'warning'`/`'info'` results never flip
`deployable`, only `'error'` does.

**Impact.** Android baseline runs become FAIL (failed_deployability) on
gradle build failures instead of INCONCLUSIVE, surfacing the
baseline-vs-skill quality gap directly in the pass/fail summary.
Domains without a build hook are unaffected (no error-severity checks =
no flip). Existing SF domains are unaffected (`skipDeployValidation` is
false there, so behavior is unchanged).

**Tests to add/update.** `decoupling` test in
`runners/protocols/__tests__/run-decision.test.ts` or near the existing
`skipDeployValidation` coverage in `c3fbfc05`.
