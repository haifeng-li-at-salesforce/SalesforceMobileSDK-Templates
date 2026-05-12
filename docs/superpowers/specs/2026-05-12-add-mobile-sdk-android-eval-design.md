# Evaluation for `add-mobile-sdk-android` Skill — Design

**Date:** 2026-05-12
**Author:** Ben Zhang
**Status:** Draft, pending implementation
**Related write-up:** `/Users/ben.zhang/Work/mobile-skill-and-eval-design.md`

---

## 1. Goal

Stand up the first evaluation for the `add-mobile-sdk-android` skill (located at `.claude/skills/add-mobile-sdk-android/SKILL.md` in this repo). The eval must:

- Measure whether the skill produces a working MSDK integration when invoked by an agent.
- Run via `adk-eval` (consumed as a published npm package — no source-level dependency on adk-core).
- Produce a comparable signal between the **`baseline`** protocol (no skill) and the **`skill`** protocol (skill loaded), so the delta justifies shipping the skill.
- Be straightforward for MSDK / AgentforceSDK / MPE teammates to extend with more cases or to clone for `add-mobile-sdk-ios`.

This design covers a single domain with a single test case as v1. Multi-case coverage and the iOS counterpart are explicit follow-ups.

---

## 2. Decisions captured

| # | Decision | Choice |
|---|---|---|
| D1 | Where the eval domain lives | In **this** repo (`SalesforceMobileSDK-Templates/eval/domains/`). Same layout the eventual `mobile-skills` repo would use, so this is a clean `git mv` later. |
| D2 | Source of starting Android project | Hand-crafted **minimal Kotlin Android app fixture** committed under `seed-data/`. Author it as part of this work. |
| D3 | Protocols | **`baseline`** + **`skill`**. `mcp_skill` is out of scope for v1. |
| D4 | Number of cases in v1 | **One** case — default prompt, placeholder consumer key, custom-scheme callback, default login host. |
| D5 | Scoring | **Gold-file diff (secondary signal) + `post-test.ts` hook (authoritative)**. The hook runs structural assertions and `./gradlew assembleDebug`. |
| D6 | Compile check command | **`./gradlew assembleDebug`** — full build to APK. |
| D7 | Eval cadence | **Manual.** No CI in v1. |
| D8 | Configuration mechanism | **`.env` file** (adk-eval's standard; loaded via `setup-env.ts`). Not exported shell vars. |

---

## 3. Repo layout

```
SalesforceMobileSDK-Templates/
├── .claude/skills/add-mobile-sdk-android/SKILL.md     # existing, unchanged
├── .env.template                                      # NEW — adk-eval config
├── .gitignore                                         # add .env, eval/.runs/, .gradle/
├── package.json                                       # NEW — minimal, with eval scripts
└── eval/
    └── domains/
        └── add-mobile-sdk-android/                    # NEW domain
            ├── eval.config.json
            ├── CONTRIBUTING.md                        # how to add cases / fork to iOS
            ├── hooks/
            │   ├── pre-test.ts
            │   └── post-test.ts
            └── datasets/
                └── add-msdk-default/                  # the v1 case
                    ├── prompt.md
                    ├── seed-data/                     # minimal Kotlin app (the "before")
                    │   ├── settings.gradle.kts
                    │   ├── build.gradle.kts
                    │   ├── gradle.properties
                    │   ├── gradle/wrapper/
                    │   │   ├── gradle-wrapper.jar
                    │   │   └── gradle-wrapper.properties
                    │   ├── gradlew
                    │   ├── gradlew.bat
                    │   └── app/
                    │       ├── build.gradle.kts
                    │       └── src/main/
                    │           ├── AndroidManifest.xml
                    │           ├── kotlin/com/example/minapp/MainActivity.kt
                    │           └── res/values/{strings,themes}.xml
                    └── gold/                          # expected "after"
                        └── app/
                            ├── build.gradle.kts                  # modified
                            └── src/main/
                                ├── AndroidManifest.xml           # modified
                                ├── kotlin/com/example/minapp/
                                │   ├── MainActivity.kt           # modified
                                │   └── MainApplication.kt        # new
                                └── res/
                                    ├── values/bootconfig.xml     # new
                                    └── xml/servers.xml           # new
```

**Two parallel trees by design.** `seed-data/` is what gets copied into the agent's working directory before it runs (the "before" state). `gold/` is the reference for similarity scoring (the "after" state). The `post-test.ts` hook is the authoritative pass/fail.

---

## 4. The minimal Kotlin Android seed app

Smallest valid Android Studio project that builds (verifies via `./gradlew assembleDebug` succeeding before the seed is treated as a fixture).

- **Package:** `com.example.minapp`
- **Module structure:** single `app` module — no library modules, no Compose, no Hilt.
- **`build.gradle.kts` (root):** declares AGP + Kotlin plugins only.
- **`app/build.gradle.kts`:** `compileSdk = 36`, `minSdk = 28`, `targetSdk = 36`, Kotlin JVM target 17. Dependencies limited to `androidx.core:core-ktx` and `androidx.appcompat:appcompat`.
- **`MainActivity.kt`:** extends `AppCompatActivity`, sets a `TextView` saying "Hello".
- **`AndroidManifest.xml`:** declares `MainActivity` with launcher intent-filter. **No `android:name` on `<application>`** — the skill adds it.
- **No `MainApplication.kt`, no `bootconfig.xml`, no `servers.xml`.** Those are what the skill creates.
- **Gradle wrapper vendored** (including `gradle-wrapper.jar`) so `./gradlew assembleDebug` works on a fresh clone.

**Version pinning (verify during implementation against `MobileSync:13.2.0`):**
- AGP 8.x
- Kotlin 2.0.x
- Gradle 8.7+

If the skill's published `MobileSync:13.2.0` requires different versions, pin to those instead.

---

## 5. Configuration files

### 5.1 `eval/domains/add-mobile-sdk-android/eval.config.json`

```json
{
  "domain": "add-mobile-sdk-android",
  "type": "code-fix",
  "protocols": ["baseline", "skill"],
  "surfaces": ["vibes"],
  "hooks": {
    "preTest": "hooks/pre-test.ts",
    "postTest": "hooks/post-test.ts"
  },
  "expectedInvocations": [
    { "name": "add-mobile-sdk-android", "type": "skill" }
  ]
}
```

Modeled on `permissionset/eval.config.json` in adk-core. The runner discriminates `code-fix` vs `metadata` based on whether `seed-data/` exists, so `type: "code-fix"` is descriptive.

### 5.2 `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/prompt.md`

```
Add the Salesforce Mobile SDK to this Android Kotlin app.

- App package: com.example.minapp
- Main activity: MainActivity
- Consumer Key: 3MVG9_PLACEHOLDER_CONSUMER_KEY
- Callback URL: msdkapp://oauth/success
- Login host: https://login.salesforce.com
```

The prompt supplies the 5 prerequisites the SKILL.md asks for, so the agent doesn't need to ask follow-ups (which automated evals can't answer). Pinning `com.example.minapp` matches the seed app's package, so gold files compare against one canonical package.

**Baseline vs. skill expectations:**
- `baseline`: agent without the skill produces something MSDK-shaped but typically wrong (incorrect dependency artifact, missing `bootconfig.xml`, wrong `MainActivity` superclass). Compile usually fails. *This is the floor we measure against.*
- `skill`: same prompt + seed, but `add-mobile-sdk-android` SKILL.md is loaded → working integration → compile succeeds.

### 5.3 `package.json` (repo root)

```json
{
  "name": "salesforce-mobile-sdk-templates-eval",
  "private": true,
  "scripts": {
    "eval:setup": "adk-eval --init",
    "eval:baseline": "adk-eval --domain add-mobile-sdk-android --protocol baseline",
    "eval:skill": "adk-eval --domain add-mobile-sdk-android --protocol skill",
    "eval:both": "npm run eval:baseline && npm run eval:skill",
    "eval:validate-env": "adk-eval --validate-env"
  },
  "devDependencies": {
    "@sfdc-internal/adk-eval": "^<latest>"
  }
}
```

Confirm the exact published version range during implementation.

### 5.4 `.env.template` (repo root)

Copied from `adk-core/packages/eval/.env.template`, trimmed to what we need, with our defaults pre-filled:

```
# -- Credentials (required) ---------------------------------------------------
EINSTEIN_API_KEY=
LANGCHAIN_API_KEY=

# -- Paths (required) ---------------------------------------------------------
VIBES_VSIX_PATH=
VIBES_SKILLS_DIR=               # absolute path to <repo>/.claude/skills
EVAL_DOMAINS_ROOT=              # absolute path to <repo>/eval/domains
VIBES_RULES_DIR=                # any folder; we don't ship rules

# -- Salesforce org (required) ------------------------------------------------
SF_TARGET_ORG=

# -- Defaults -----------------------------------------------------------------
EINSTEIN_BASE_URL=https://bot-svc-llm.sfproxy.einstein2.test1-uswest2.aws.sfdc.cl/v1.0
EINSTEIN_MODEL=claude-4-sonnet
EINSTEIN_MODEL_PROVIDER=Anthropic
EINSTEIN_CLIENT_FEATURE_ID=EinsteinForDevelopers

LANGCHAIN_PROJECT=mobile-msdk-android-evals
LANGCHAIN_TRACING_V2=true
LANGCHAIN_ENDPOINT=https://api.smith.langchain.com
LANGCHAIN_CALLBACKS_BACKGROUND=true

TEST_MODEL=vibes-pw-default
```

### 5.5 `.gitignore` additions

```
.env
eval/.runs/
eval/output/
.gradle/
```

Verify the actual workspace path adk-eval uses during implementation by inspecting `vibes-playwright/client.ts` and adjust if needed.

---

## 6. Hooks

### 6.1 `pre-test.ts`

Sanity checks before the agent runs. Mirrors the `permissionset` pattern — logging + validation, no side effects.

```ts
import type { PreTestHookContext } from '@sfdc-internal/adk-eval';

export default async function prepareAddMobileSdkAndroid(
  ctx: PreTestHookContext,
): Promise<void> {
  console.log(`[add-mobile-sdk-android:preTest] ${ctx.testCaseName}`);
  console.log(`[add-mobile-sdk-android:preTest] Domain dir: ${ctx.domainDir}`);

  // Verify seed-data has a buildable starting point
  const requiredSeeds = [
    'app/build.gradle.kts',
    'app/src/main/AndroidManifest.xml',
    'gradlew',
  ];
  // Warn (not fail) if any are missing — surface misconfigured cases early.

  // Light prompt sanity: must mention MSDK and supply key prerequisites
  const p = ctx.prompt.toLowerCase();
  for (const kw of ['mobile sdk', 'package', 'consumer key', 'callback']) {
    if (!p.includes(kw)) {
      console.warn(`[add-mobile-sdk-android:preTest] Prompt missing keyword: ${kw}`);
    }
  }
}
```

### 6.2 `post-test.ts`

The authoritative pass/fail. Two tiers:

**Tier 1 — structural assertions** (fast, cheap, catch obvious failures before the slow build). One `HookAssertionResult` per check:

- `app/build.gradle.kts` contains `com.salesforce.mobilesdk:MobileSync:` (any 13.x version).
- `AndroidManifest.xml` has `android:name=".MainApplication"` on `<application>`.
- `app/src/main/kotlin/.../MainApplication.kt` exists and calls `MobileSyncSDKManager.initNative(`.
- `MainActivity.kt` extends `SalesforceActivity`.
- `app/src/main/res/values/bootconfig.xml` exists with `remoteAccessConsumerKey` + `oauthRedirectURI`.
- `app/src/main/res/xml/servers.xml` exists with a `<server` element.

**Tier 2 — `./gradlew assembleDebug`:**

- Run from the agent's output directory (where seed-data was copied + mutated by the agent).
- Capture stdout/stderr; cap with a 10-minute timeout (cold-cache MSDK download + Gradle daemon warmup is realistically ~3–5 min; subsequent runs ~30–60 sec).
- Parse exit code → single `HookAssertionResult` with severity `error`.
- On failure, attach last ~50 lines of build output to the assertion message so the LangSmith run shows *why* it broke.

**Environment precheck at start of post-test** (fail fast with a clear "environment not configured" message rather than a confusing Gradle error):

- JDK 17 available (`java -version`).
- `ANDROID_HOME` set.
- `compileSdk = 36` Android platform installed.
- Network access to Maven Central + Google Maven (light reachability check; skip if too slow).

Recommend the runner caches `~/.gradle` between cases to keep latency manageable.

---

## 7. Contributor doc

**File:** `eval/domains/add-mobile-sdk-android/CONTRIBUTING.md`

Lives next to the artifacts it describes, so anyone reading the domain folder sees it immediately. When `add-mobile-sdk-ios` lands, it gets its own `CONTRIBUTING.md` with iOS-specific recipes — same pattern, different content.

**Outline:**

1. **Setup (one-time)** — prerequisites and credentials:
   - Node 20+, JDK 17, Android SDK with `compileSdk = 36`, `ANDROID_HOME` exported.
   - Salesforce org access: `sf org login web --instance-url <url> --alias mobile-eval-org`.
   - `npm install`.
   - `cp .env.template .env`, then `npx adk-eval --init` (interactive wizard) or fill in manually using the comments.
   - Required values: Einstein API key (request via #genai-nonprod-api-key-requests Slack or the 1Password "lightning-gpt" vault), LangSmith API key, VSIX path (from `npx adk-eval --download-vsix`).
   - **Tell adk-eval where this repo's skills and domains live.** Set both as absolute paths in `.env`:
     - `VIBES_SKILLS_DIR` → `<repo>/.claude/skills` (where `add-mobile-sdk-android/SKILL.md` lives).
     - `EVAL_DOMAINS_ROOT` → `<repo>/eval/domains` (where this domain lives).

     Example, if you cloned this repo as `~/work/SalesforceMobileSDK-Templates`:
     ```
     VIBES_SKILLS_DIR=/Users/yourname/work/SalesforceMobileSDK-Templates/.claude/skills
     EVAL_DOMAINS_ROOT=/Users/yourname/work/SalesforceMobileSDK-Templates/eval/domains
     ```
     Note: implementation verifies whether `EVAL_DOMAINS_ROOT` is an env var or a CLI flag (see open item #1 below). If it's a flag, this sub-step becomes "pass `--domains-root <path>` to `adk-eval`," and the `package.json` scripts already handle it for you.
   - `npx adk-eval --validate-env` to verify the env is sane.
   - `npm run eval:baseline` and `npm run eval:skill`.

2. **What this evaluates** — one paragraph: skill under test, what "good" looks like, scoring (structural + `assembleDebug`).

3. **Anatomy of a case** — the four files/dirs that make up `datasets/<case-name>/`:
   - `prompt.md` — what to write, which prerequisites to include, baseline vs. skill expectations.
   - `seed-data/` — what a starting Android project must contain to be buildable; pointer to the canonical seed app.
   - `gold/` — what to put here vs. what the post-test hook checks. "You don't need gold files for things the hook fully covers, but they help human reviewers diff regressions."
   - When to put case-specific overrides vs. extending the shared hook.

4. **Three concrete recipes** (copy-paste-edit):
   - **Recipe A: vary the prompt only** (e.g., sandbox login host) — reuse existing `seed-data/`, change `prompt.md`, regenerate `gold/`.
   - **Recipe B: vary the starting project** (e.g., app already has a custom `Application` class — does the skill correctly merge instead of overwrite?) — new `seed-data/` tree, new `gold/`, may need a one-off check in the hook.
   - **Recipe C: bootstrap a new domain** (`add-mobile-sdk-ios`) — what to clone from this domain, what's iOS-specific (Xcode project, `Podfile`, `xcodebuild` instead of `gradlew`).

5. **Running locally** — exact commands using both `npm run` scripts and the underlying `adk-eval` invocation.

6. **Authoring the gold tree** — recommended workflow: run the agent once with the skill, eyeball the output, copy to `gold/`. Note this is *seeding*, not validating — the post-test hook is the validator.

7. **Common mistakes** — short list:
   - Committing `.env` (never; `.gitignore` should already prevent this).
   - Reusing someone else's `EINSTEIN_API_KEY` (keys are per-user).
   - LangSmith runs landing in the wrong project (set `LANGCHAIN_PROJECT` so your runs are filterable).
   - VSIX out of date (re-run `adk-eval --download-vsix` periodically).
   - Forgetting to commit `gradle-wrapper.jar`.
   - Hardcoding a path that breaks on someone else's machine.
   - Gold files containing a different package name than `seed-data/`.
   - Post-test failures that are *environment* problems mistaken for *skill* problems.

8. **Where to look when something's wrong** — pointers to: the LangSmith run, the captured `assembleDebug` output, the structural-check assertion names so a failing case is greppable.

---

## 8. Open items the implementation must verify

These are *known assumptions* that we want the implementation step to confirm rather than trust. Each has a clear answer-finding path; none are likely to change the design materially, but if any do, the design adapts.

1. **`EVAL_DOMAINS_ROOT` discovery semantics.** The original write-up references `EVAL_DOMAINS_ROOT`, and adk-core source references it, but it's not in `.env.template`. Resolve by running `adk-eval --help` or examining the CLI source. It may be a CLI flag, an env var, or implicit from `cwd`. If discovery requires more than we expect, adapt the `package.json` scripts.

2. **Output workspace path.** Confirm the actual path adk-eval uses for the agent's working directory (where `seed-data/` is copied to) by reading `vibes-playwright/client.ts`. Adjust `.gitignore` to match.

3. **`MobileSync:13.2.0` version compatibility matrix.** Pin AGP / Kotlin / Gradle versions in the seed app to versions known to work with the SDK artifact. Verify by building the seed manually before treating it as a fixture.

4. **`@sfdc-internal/adk-eval` published version.** Latest stable on the internal npm registry — pin in `package.json`.

5. **Auth mechanism for Vibes.** The runner drives Agentforce Vibes; verify what beyond `SF_TARGET_ORG` is needed, document in `CONTRIBUTING.md` Setup section.

---

## 9. Out of scope for v1

Explicitly enumerated so we don't pull them in mid-implementation:

- Public mirror of this repo.
- Migration to a separate `mobile-skills` repo (the directory layout is the same, so it's a clean `git mv` later).
- iOS domain (`add-mobile-sdk-ios`) — but the contributor doc explains how to add it.
- Multiple cases beyond the first.
- The `mcp_skill` protocol.
- LangSmith dashboards, score thresholds, alert wiring — runs upload to LangSmith via adk-core's existing integration; we just consume the output.
- CI workflow on every PR — manual runs only.

---

## 10. Lifecycle reminder

Per the original write-up: this eval is the third stage in the MSDK skill lifecycle (Author → Validate → Run eval → Ship). This design covers the "Run eval" stage only. Authoring already happened (the SKILL.md exists). Validation in CI and shipping into sf-skills are separate workflows.
