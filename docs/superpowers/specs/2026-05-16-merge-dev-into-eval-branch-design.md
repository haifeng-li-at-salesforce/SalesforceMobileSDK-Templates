# Merge `dev` into the eval branch — design

**Date:** 2026-05-16
**Branch:** `ben/W-22453398-eval-onboarding`
**Work item:** W-22453398

## Goal

Bring the eval branch up to date with `upstream/dev`, which has accumulated three changes that affect the `add-mobile-sdk-android` eval domain:

1. **Consumer-skill reorganization** (PR #508): all consumer skills moved from `.claude/skills/<each>/` to `./skills/` at the repo root.
2. **Consumer-skill consolidation** (PR #509): the standalone Android/iOS consumer skills (`add-mobile-sdk-*`, `add-smartstore-*`, `add-mobilesync-*`, `create-*-app-with-mobile-sdk`, `add-biometric-auth-*`) were merged into two scenario-based skills: `skills/android-mobile-sdk/SKILL.md` and `skills/ios-mobile-sdk/SKILL.md`.
3. **Gradle/AGP/Kotlin bump** (PR #511): `AndroidNativeKotlinTemplate` upgraded to Gradle 9.4.1, AGP 9.1.1, Kotlin 2.3.20.

The eval branch was forked before these landed and currently points at `.claude/skills/add-mobile-sdk-android/SKILL.md` (which no longer exists on `dev`). After the merge, the eval must run green against the new skill location and consolidated content.

## Non-goals

- An iOS eval domain (none exists yet).
- Enforcing gold-file diffing in `post-test.ts`. Current contract is "gradle build passes" alone; that stays.
- Updating historical specs/plans (`docs/superpowers/specs/2026-05-12-...md`, `docs/superpowers/plans/2026-05-12-...md`). Those are point-in-time records.
- Changes to `.claude/skills/` SDK-developer skills.

## Architecture

Two commits land on top of the current branch tip (`25e8899`):

### Commit A — `Merge branch 'dev' into ben/W-22453398-eval-onboarding`

A `git merge dev` that requires one intentional conflict resolution (revised 2026-05-16 after first attempt; original spec assumed clean auto-merge).

Conflict surfaced: `.claude/skills/add-mobile-sdk-android/SKILL.md` is `modify/delete` — branch commit `8d6bf00` ("tweaked the skill and dataset for make it happy") modified the standalone skill while dev deleted it during consolidation. Branch intent wins: `8d6bf00` deliberately steered the Add-SDK skill toward **base SDK only** (`SalesforceSDK:13.2.0` + `SalesforceSDKManager`), framed as "this is the base; SmartStore and MobileSync are separate steps." The consolidated skill on dev contradicts this by teaching `MobileSync:13.2.0` + `MobileSyncSDKManager` (which transitively pulls everything) in its Add-Mobile-SDK scenario.

Resolution:

1. Accept dev's delete: `git rm .claude/skills/add-mobile-sdk-android/SKILL.md`. The standalone skill is gone.
2. Patch `skills/android-mobile-sdk/SKILL.md` Add-Mobile-SDK section to mirror `8d6bf00`'s intent:
   - Switch the dependency to `implementation("com.salesforce.mobilesdk:SalesforceSDK:13.2.0")`.
   - Switch the manager to `SalesforceSDKManager` from `com.salesforce.androidsdk.app`.
   - Add the framing: this scenario adds OAuth + REST only; SmartStore and MobileSync are separate scenarios within the same consolidated skill.
   - Update the checklist accordingly.
3. Stage both changes; complete the merge with the default merge message.

This keeps Commit A as a single merge commit, but with intentional content for the conflict resolution. The other consumer-skill deletions (siblings of the consolidated set) auto-resolve cleanly, as do dev's additions (`skills/android-mobile-sdk/SKILL.md`, `skills/ios-mobile-sdk/SKILL.md`, `skills/README.md`, AGP 9 toolchain).

If any *other* conflict surfaces during resolution: abort with `git merge --abort` and escalate. No improvising.

Validation gates after Commit A:
- `ls skills/android-mobile-sdk/SKILL.md` exists, frontmatter `name: android-mobile-sdk`.
- `grep "SalesforceSDK:13.2.0" skills/android-mobile-sdk/SKILL.md` matches the patched dependency line in the Add-Mobile-SDK section.
- `ls .claude/skills/add-mobile-sdk-android/` errors ("no such file").
- `eval/` directory is intact.
- `AndroidNativeKotlinTemplate/build.gradle.kts` shows AGP `9.1.1`.

### Commit B — `chore(eval): retarget eval at consolidated android-mobile-sdk skill [W-22453398]`

A single commit, but built iteratively (see "Iteration loop" below). Sub-steps:

1. **Minimum viable retarget** so the eval can launch at all (file-by-file changes below).
2. **Seed-only build sanity** before involving the agent.
3. **Iteration loop** until `compile:assembleDebug` passes for both default GPT-5 and `VIBES_MODEL=claude-45-sonnet`.
4. **Stage and commit.**

If iteration required edits to `skills/android-mobile-sdk/SKILL.md`, those edits ride along in Commit B as one logical "re-align eval and skill" change. If the skill edits are non-trivial (>30 lines or replace a documented step), they split out as **Commit C** with their own message.

## File-by-file changes (Commit B, minimum-viable-retarget)

### `.env.template`

Update the comment and the variable hint on line 23:

```diff
-# Absolute path to <repo>/.claude/skills (where add-mobile-sdk-android lives).
+# Absolute path to <repo>/skills (where android-mobile-sdk lives).
 VIBES_SKILLS_DIR=
```

The local `.env` (uncommitted) gets `VIBES_SKILLS_DIR` updated to `<repo>/skills` for our own runs.

### `eval/domains/add-mobile-sdk-android/eval.config.json`

```diff
   "expectedInvocations": [
-    { "name": "add-mobile-sdk-android", "type": "skill" }
+    { "name": "android-mobile-sdk", "type": "skill" }
   ]
```

The `domain` field stays `add-mobile-sdk-android`. Domain name is the eval's identifier and need not match the skill name.

### `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/`

Revised 2026-05-16: the original plan was to rewrite gold to `MobileSync:13.2.0` + `MobileSyncSDKManager`, but Commit A's conflict resolution preserved `8d6bf00`'s intent (Add-SDK = base only). After the merge, the consolidated skill teaches `SalesforceSDK:13.2.0` + `SalesforceSDKManager`, which is what the current gold already says. **No changes needed to existing gold files.**

`gold/app/build.gradle.kts`, `gold/app/src/main/java/com/example/minapp/MainApplication.kt`, `AndroidManifest.xml`, `bootconfig.xml`, `servers.xml`, and `MainActivity.kt` all stay as-is.

Add a new gold file for parity with what the skill writes: `gold/app/src/main/res/values/strings.xml` with `<string name="app_name">minapp</string>`.

### `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/`

Bump toolchain to match dev's `AndroidNativeKotlinTemplate`.

`seed-data/build.gradle.kts`:

```diff
-        classpath("com.android.tools.build:gradle:8.12.0")
-        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:1.9.24")
+        classpath("com.android.tools.build:gradle:9.1.1")
+        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:2.3.20")
```

`seed-data/gradle/wrapper/gradle-wrapper.properties`:

```diff
-distributionUrl=https\://services.gradle.org/distributions/gradle-8.14.3-bin.zip
+distributionUrl=https\://services.gradle.org/distributions/gradle-9.4.1-bin.zip
```

`seed-data/gradle.properties` (additions):

```diff
+android.nonTransitiveRClass=false
+android.builtInKotlin=false
+android.newDsl=false
```

(Cordova-specific `cdvCompileSdkVersion`/`cdvMinSdkVersion` from dev's template are not relevant to the seed app.)

### Move CONTRIBUTING.md

`git mv eval/domains/add-mobile-sdk-android/CONTRIBUTING.md eval/CONTRIBUTING.md`, then patch:

- Replace every `.claude/skills/add-mobile-sdk-android/SKILL.md` with `skills/android-mobile-sdk/SKILL.md`.
- Replace `<repo>/.claude/skills` with `<repo>/skills` in `VIBES_SKILLS_DIR` examples.
- Add a short "Domains" section explaining domains live under `eval/domains/<name>/` (the doc is now cross-domain).
- Note that the eval targets the **Add Mobile SDK** scenario inside the consolidated `android-mobile-sdk` skill.
- Document the `VIBES_MODEL` knob: default is GPT-5; set `VIBES_MODEL=claude-45-sonnet` to test against Claude 4.5 Sonnet. Note that `EINSTEIN_MODEL` does NOT control the Vibes-surface model.

### Untracked / out of scope

- `.claude/settings.json` (untracked, local-only) carries stale path references. Leave it alone unless the user asks; not part of any commit.
- `docs/superpowers/specs/2026-05-12-...-design.md` and `plans/2026-05-12-...md`: leave as-is. Point-in-time records.
- The other consumer-skill dirs deleted on `dev`: handled automatically by the merge; eval references none of them.

## Iteration loop

Commit B is finalized only after `npm run eval:skill` passes for both models.

### Loop control

```
for model in [default GPT-5, VIBES_MODEL=claude-45-sonnet, default GPT-5 (regression check)]:
    set/unset VIBES_MODEL accordingly
    runs_without_progress = 0
    while not green:
        run npm run eval:skill (clean-env wrapper, see memory eval_env_quirks)
        classify failure (decision tree below) -> apply fix -> loop
        if this run failed at the same check with the same message as the previous run:
            runs_without_progress += 1
        else:
            runs_without_progress = 0
        if runs_without_progress >= 5:
            STOP, escalate to user
```

"Same check with the same message" means identical `name` field in `QualityCheckResult` AND substantively identical `message` (modulo paths and timestamps). A different gradle error at the same `compile:assembleDebug` check counts as progress.

The third pass (default GPT-5 again) is the regression check: confirms changes made to satisfy Sonnet did not break GPT-5.

### Failure triage decision tree

Evaluated top-down on each `npm run eval:skill` failure:

1. **Pre-test hook warnings** (`hooks/pre-test.ts` complains about missing seed files or prompt keywords)
   → fix `seed-data/` or `prompt.md`.
2. **Env precheck failure** (`env:jdk-17`, `env:android-home`, `env:android-platform-36`)
   → not a content problem. Stop, surface to user.
3. **`compile:assembleDebug` fails on unmodified seed** (sanity sub-step before the agent runs)
   → fix `seed-data/`. Never edit gold or skill in response to a seed-only failure.
4. **`compile:assembleDebug` fails on agent output, error references SDK API** (e.g. `unresolved reference: MobileSyncSDKManager`)
   → skill bug. Fix `skills/android-mobile-sdk/SKILL.md`.
5. **`compile:assembleDebug` fails on agent output, error references AGP/Gradle DSL**
   → first try fixing in `seed-data/` (e.g. `gradle.properties` flag). If the skill emits AGP-9-invalid DSL itself, fix the skill.
6. *(Gold-diff is not enforced by `post-test.ts` today — agent output that builds but differs from gold is a pass. Gold serves as a reviewer reference, not a failure mode. No triage step here.)*
7. **`compile:assembleDebug` fails on agent output, error references project structure** (e.g. agent renamed `MainActivity.kt`)
   → tighten `prompt.md` first; skill change as last resort.
8. **Agent never invoked the skill** (`expectedInvocations` mismatch in trace)
   → adjust prompt phrasing first; skill description as second resort.
9. **Anything else** (timeout, harness crash, langsmith error)
   → not skill/eval content. Surface to user.

### Escalation triggers

- Five consecutive no-progress runs on a single model.
- Two distinct skill edits required for the same model (suggests skill is misaligned with current MSDK 13.2.0, beyond just incomplete).
- Env precheck failure.
- Fix would require changing `post-test.ts`, `eval.config.json` schema, or anything the eval framework owns.

When escalating, bring: prompt, agent output diff, gradle tail, failure classification, proposed next change.

## Validation gates and commit-time checklist

### Pre-Commit-A

- Working tree clean except untracked `.claude/settings.json`.
- Branch at `25e8899`. Local `dev` at `68df14d`.

### Post-Commit-A (gates listed above under Architecture)

### Pre-Commit-B

- Re-read `skills/android-mobile-sdk/SKILL.md` "Add Mobile SDK" section after the merge. Confirm gold rewrite still matches.
- Apply the file-by-file changes listed under "File-by-file changes (Commit B, minimum-viable-retarget)".
- **Seed-only build sanity**: copy `seed-data/` to `/tmp/seed-check/`, run `./gradlew assembleDebug --no-daemon`. Must pass before involving the agent.

### Iteration loop

Run as described above until both models green. The clean-env launcher prefix from session memory:

```
env -i HOME=$HOME PATH=$PATH SHELL=$SHELL USER=$USER TERM=$TERM LANG=$LANG \
    ANDROID_HOME=$ANDROID_HOME JAVA_HOME=$JAVA_HOME \
    NODE_EXTRA_CA_CERTS=$NODE_EXTRA_CA_CERTS NODE_TLS_REJECT_UNAUTHORIZED=$NODE_TLS_REJECT_UNAUTHORIZED \
    npm run eval:skill
```

### Commit-B time

- `git status` review — every change is intentional. No edits to `.vibes-env/` or local `.env`.
- Files added:
  - `.env.template`
  - `eval/CONTRIBUTING.md` (renamed; git tracks via `-M`)
  - `eval/domains/add-mobile-sdk-android/eval.config.json`
  - `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/**`
  - `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/build.gradle.kts`
  - `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradle.properties`
  - `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradle/wrapper/gradle-wrapper.properties`
  - Possibly `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/prompt.md` (only if iteration tightened it).
  - Possibly `skills/android-mobile-sdk/SKILL.md` (only if iteration required it; otherwise split to Commit C).
- Files NOT committed: local `.env`, `.vibes-env/`, `.claude/settings.json`.
- Commit message:

```
chore(eval): retarget eval at consolidated android-mobile-sdk skill [W-22453398]

- Skill consolidation (PR #509) replaced .claude/skills/add-mobile-sdk-android
  with skills/android-mobile-sdk (scenario-based progressive disclosure)
- Update VIBES_SKILLS_DIR template path and eval.config.json expectedInvocations
- Rewrite gold to match the consolidated skill's "Add Mobile SDK" scenario
  (MobileSync:13.2.0 + MobileSyncSDKManager.initNative)
- Bump seed-data toolchain to AGP 9.1.1 / Gradle 9.4.1 / Kotlin 2.3.20
  to match dev's AndroidNativeKotlinTemplate (PR #511)
- Move CONTRIBUTING.md from eval/domains/add-mobile-sdk-android/ to eval/
  (now cross-domain) and document VIBES_MODEL knob

Verified: npm run eval:skill green for both GPT-5 (default) and
VIBES_MODEL=claude-45-sonnet.
```

### Optional Commit C

If iteration required non-trivial skill edits:

```
fix(skill): <what changed> in android-mobile-sdk Add-SDK scenario [W-22453398]
```

Mention the failure mode it addressed and which model surfaced it.

## Risks and mitigations

| Risk | Mitigation |
|------|-----------|
| AGP 9 breaks the seed app on its own. | Seed-only build sanity step before any agent run. Fix in seed-data, not skill. |
| Consolidated skill teaches an API that doesn't exist at MSDK 13.2.0. | Decision-tree step 4 catches it; skill edit allowed (last resort). |
| Skill change to satisfy Sonnet regresses GPT-5. | Third-pass regression check (default GPT-5 after Sonnet). |
| Gold drifts from skill output even though build passes. | Gold isn't enforced today; document in CONTRIBUTING.md that it's reviewer guidance. Don't loop on it. |
| Merge conflict appears unexpectedly. | `git merge --abort`, escalate. No improvising during a merge. |
| Eval-harness env quirks (ELECTRON_RUN_AS_NODE, IPC socket length) recur. | Use the clean-env wrapper from `memory/eval_env_quirks.md` for every run. |
