# Merge `dev` into the eval branch — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Merge `upstream/dev` (skill reorg/consolidation + AGP 9 bump) into the eval branch, then retarget the Android eval at the consolidated `skills/android-mobile-sdk` skill so `npm run eval:skill` passes for both default GPT-5 and `VIBES_MODEL=claude-45-sonnet`.

**Architecture:** Two commits. Commit A is a plain `git merge dev` (expected to be clean — branch hasn't touched files dev modifies). Commit B retargets the eval (env template path, eval.config.json skill name, gold rewrite, seed Gradle/AGP/Kotlin bump, CONTRIBUTING.md move) and is built iteratively against `npm run eval:skill`, with a documented failure-triage tree, until both models pass. Optional Commit C only if iteration required non-trivial skill edits.

**Tech Stack:** Git, Node 20+, npm, Gradle 9.4.1, AGP 9.1.1, Kotlin 2.3.20, JDK 17, Android SDK (platform 36), `@sfdc-internal/adk-eval` 2.128.0, Vibes/AFV surface (Playwright Electron driving VS Code).

**Spec:** `docs/superpowers/specs/2026-05-16-merge-dev-into-eval-branch-design.md`

---

## File Structure

This plan touches a small number of files in narrow ways. No new modules.

**Created:**
- `eval/CONTRIBUTING.md` — moved from `eval/domains/add-mobile-sdk-android/CONTRIBUTING.md` and rewritten to be cross-domain.
- `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/src/main/res/values/strings.xml` — new gold file matching what the skill writes.

**Modified:**
- `.env.template` — comment + variable hint for `VIBES_SKILLS_DIR`.
- `eval/domains/add-mobile-sdk-android/eval.config.json` — `expectedInvocations[0].name`.
- `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/build.gradle.kts` — AGP 9.1.1, Kotlin 2.3.20.
- `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradle/wrapper/gradle-wrapper.properties` — Gradle 9.4.1.
- `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradle.properties` — three AGP-9 compatibility flags.

**Modified by Commit A's conflict resolution (already in-tree after Task 2):**
- `skills/android-mobile-sdk/SKILL.md` — Add-Mobile-SDK scenario edited to teach `SalesforceSDK:13.2.0` + `SalesforceSDKManager` (preserves `8d6bf00`'s base-SDK intent).

**Deleted (via rename):**
- `eval/domains/add-mobile-sdk-android/CONTRIBUTING.md` — replaced by `eval/CONTRIBUTING.md`.

**Possibly modified during iteration (Task 8):**
- `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/prompt.md`
- `skills/android-mobile-sdk/SKILL.md`
- additional `seed-data/` files beyond the toolchain bump

**Untracked, not part of any commit:**
- `.claude/settings.json` (local-only; carries stale paths but harmless)
- `.env` (uncommitted; updated locally for runs)
- `.vibes-env/` (runtime artifacts)

---

## Task 1: Pre-flight checks

**Files:** none modified.

- [ ] **Step 1: Confirm branch and tip**

Run:
```bash
git rev-parse --abbrev-ref HEAD
git rev-parse HEAD
```
Expected:
```
ben/W-22453398-eval-onboarding
1b50376...   # spec commit; or whichever HEAD is current
```

- [ ] **Step 2: Confirm working tree clean except known untracked**

Run: `git status --porcelain`
Expected output contains at most:
```
?? .claude/settings.json
```
If anything else appears (modified files, other untracked files), stop and surface to user.

- [ ] **Step 3: Confirm local `dev` is at upstream's latest**

Run: `git rev-parse dev && git rev-parse upstream/dev`
Expected: both print `68df14d…` (same SHA).
If they differ, run `git fetch upstream dev:dev` first.

- [ ] **Step 4: Confirm prerequisites for the eval (informational; do not fail the plan)**

Run each:
```bash
java -version 2>&1 | head -1
echo "ANDROID_HOME=$ANDROID_HOME"
test -d "$ANDROID_HOME/platforms/android-36" && echo "android-36 OK" || echo "android-36 MISSING"
node -v
```
Expected: JDK 17.x, ANDROID_HOME set to a real dir, `android-36 OK`, Node 20+.
If any are missing, the eval iteration loop (Task 6) will fail at env precheck — fix before starting Task 6, not now.

---

## Task 2: Commit A — `git merge dev` (with one conflict resolution)

**Files affected by intentional conflict resolution:**
- Delete: `.claude/skills/add-mobile-sdk-android/SKILL.md` (accept dev's delete)
- Modify: `skills/android-mobile-sdk/SKILL.md` (port `8d6bf00`'s base-SDK intent into the consolidated skill's Add-Mobile-SDK scenario)

Revised 2026-05-16: first attempt surfaced a `modify/delete` conflict on `.claude/skills/add-mobile-sdk-android/SKILL.md`. Branch `8d6bf00` modified the skill to teach base SDK only (`SalesforceSDK:13.2.0` + `SalesforceSDKManager`); dev deleted the file as part of consolidation. Branch intent wins. The plan resolves the conflict by porting `8d6bf00`'s teaching into the consolidated skill on dev.

- [ ] **Step 1: Run the merge**

Run: `git merge dev 2>&1`

Expected: exit code 1 with `CONFLICT (modify/delete): .claude/skills/add-mobile-sdk-android/SKILL.md deleted in dev and modified in HEAD.`

If conflicts surface on **any other path**, abort with `git merge --abort` and escalate. No improvising.

- [ ] **Step 2: Confirm only the expected conflict**

Run: `git status | grep -i "unmerged\|conflict\|deleted by"`
Expected: a single unmerged path: `deleted by them: .claude/skills/add-mobile-sdk-android/SKILL.md`.

If anything else is unmerged: `git merge --abort` and escalate.

- [ ] **Step 3: Accept dev's delete**

Run: `git rm .claude/skills/add-mobile-sdk-android/SKILL.md`
Expected: file removed; the conflict is resolved on this path.

- [ ] **Step 4: Patch `skills/android-mobile-sdk/SKILL.md` Add-Mobile-SDK scenario to teach base SDK only**

Open `skills/android-mobile-sdk/SKILL.md` and locate the section between `<a name="add-mobile-sdk"></a>` and `<a name="add-smartstore"></a>`.

Apply the following edits to that section only — leave the Create-New-App, SmartStore, MobileSync, and Biometric scenarios untouched:

a) The opening paragraph after the Step 1 heading currently reads (approximately):

```
In `app/build.gradle.kts`, add `MobileSyncSDKManager`. Using `MobileSync` as the single dependency pulls in `SmartStore` and `SalesforceSDKCore` transitively.
```

Replace with:

```
In `app/build.gradle.kts`, add the `SalesforceSDK` artifact (Mobile SDK Core) via Maven Central:
```

b) The dependency block currently reads:

```kotlin
dependencies {
    implementation("com.salesforce.mobilesdk:MobileSync:13.2.0")
}
```

Replace with:

```kotlin
dependencies {
    implementation("com.salesforce.mobilesdk:SalesforceSDK:13.2.0")
}
```

c) Locate the import line in the `MainApplication.kt` example:

```kotlin
import com.salesforce.androidsdk.mobilesync.app.MobileSyncSDKManager
```

Replace with:

```kotlin
import com.salesforce.androidsdk.app.SalesforceSDKManager
```

d) In the same `MainApplication.kt` example, replace the `initNative` call:

```kotlin
        MobileSyncSDKManager.initNative(applicationContext, MainActivity::class.java)
```

with:

```kotlin
        SalesforceSDKManager.initNative(applicationContext, MainActivity::class.java)
```

e) Locate the prose paragraph immediately after the `MainApplication.kt` example. It currently mentions `MobileSyncSDKManager.initNative()`. Change `MobileSyncSDKManager` to `SalesforceSDKManager` in that paragraph.

f) Add this clarifying note immediately after the `MainApplication.kt` paragraph (before "Step 3" heading):

```
> **Adding SmartStore or MobileSync later?** Those are separate scenarios in this same skill (Section: Add SmartStore / Add MobileSync). They swap the dependency artifact and the SDK manager class. Don't pre-emptively pull them in here — start with `SalesforceSDK` and stay on it for the base authentication scenario.
```

g) In the section's checklist (near the end of the Add-Mobile-SDK section, before the `<a name="add-smartstore">` marker), update:

```
- [ ] `MobileSync` dependency added to `app/build.gradle.kts`
- [ ] `MainApplication.kt` created and calls `MobileSyncSDKManager.initNative()`
```

to:

```
- [ ] `SalesforceSDK` dependency added to `app/build.gradle.kts`
- [ ] `MainApplication.kt` created and calls `SalesforceSDKManager.initNative()`
```

- [ ] **Step 5: Stage the patched skill**

Run: `git add skills/android-mobile-sdk/SKILL.md`

- [ ] **Step 6: Verify staged changes**

Run: `git status`
Expected:
- `Changes to be committed:` lists `deleted: .claude/skills/add-mobile-sdk-android/SKILL.md` and `modified: skills/android-mobile-sdk/SKILL.md`, plus all the dev-side adds/deletes/mods that auto-resolved.
- `Unmerged paths:` empty (or absent).

Run: `git diff --cached skills/android-mobile-sdk/SKILL.md | head -80`
Expected: shows the Add-Mobile-SDK scenario edits. Spot-check that no other section was touched.

- [ ] **Step 7: Complete the merge**

Run: `git commit --no-edit`

(`git commit` with no `-m` and no edits invoked uses the default merge message git pre-staged: `Merge branch 'dev' into ben/W-22453398-eval-onboarding`. We use `--no-edit` to avoid opening an editor.)

Expected: a merge commit lands. `git log --oneline -3` first line starts with `Merge branch 'dev'`.

- [ ] **Step 8: Post-merge validation**

Run:
```bash
ls skills/android-mobile-sdk/SKILL.md
grep -c "SalesforceSDK:13.2.0" skills/android-mobile-sdk/SKILL.md
grep -c "MobileSync:13.2.0" skills/android-mobile-sdk/SKILL.md
ls .claude/skills/add-mobile-sdk-android 2>&1
ls eval/domains/add-mobile-sdk-android/
grep "com.android.tools.build:gradle:" AndroidNativeKotlinTemplate/build.gradle.kts
```
Expected:
- The skill exists.
- `SalesforceSDK:13.2.0` count is at least 1 (the patched Add-SDK scenario).
- `MobileSync:13.2.0` count remains > 0 — the **MobileSync** scenario in the same skill still teaches MobileSync, that's correct. We only changed the Add-Mobile-SDK scenario. If the count is 0, you over-replaced; revert and redo Step 4 more carefully.
- `.claude/skills/add-mobile-sdk-android` errors with "No such file or directory".
- eval domain still lists `CONTRIBUTING.md`, `datasets`, `eval.config.json`, `hooks`.
- AGP classpath shows `9.1.1`.

---

## Task 3: Re-read the consolidated skill's "Add Mobile SDK" scenario

**Files:** none modified. This task ensures Task 5's gold rewrite still matches what the skill teaches after the merge.

- [ ] **Step 1: Read the relevant section of the skill**

Run:
```bash
sed -n '/<a name="add-mobile-sdk">/,/<a name="add-smartstore">/p' skills/android-mobile-sdk/SKILL.md
```

Confirm the scenario teaches:
- `implementation("com.salesforce.mobilesdk:MobileSync:13.2.0")` as the single dependency
- `import com.salesforce.androidsdk.mobilesync.app.MobileSyncSDKManager`
- `MobileSyncSDKManager.initNative(applicationContext, MainActivity::class.java)` in `MainApplication.onCreate`
- `MainActivity` extends `SalesforceActivity`
- `bootconfig.xml` under `app/src/main/res/values/`
- `servers.xml` under `app/src/main/res/xml/`
- `strings.xml` with `<string name="app_name">…</string>`

If anything diverges from the design doc, stop and bring the diff back to the user — Task 5's gold rewrite needs to match the skill verbatim.

- [ ] **Step 2: Confirm the skill's frontmatter `name` is `android-mobile-sdk`**

Run: `head -5 skills/android-mobile-sdk/SKILL.md`
Expected `name: android-mobile-sdk`.

This is what `eval.config.json` `expectedInvocations` must reference in Task 4.

---

## Task 4: Update `.env.template` and `eval.config.json` (skill retarget)

**Files:**
- Modify: `.env.template:23`
- Modify: `eval/domains/add-mobile-sdk-android/eval.config.json:12`

- [ ] **Step 1: Update `.env.template`**

Open `.env.template`. Replace the line on line 23 (and its comment on line 22):

Before:
```
# Absolute path to <repo>/.claude/skills (where add-mobile-sdk-android lives).
VIBES_SKILLS_DIR=
```

After:
```
# Absolute path to <repo>/skills (where android-mobile-sdk lives).
VIBES_SKILLS_DIR=
```

- [ ] **Step 2: Update `eval/domains/add-mobile-sdk-android/eval.config.json`**

Open the file. Change:
```json
  "expectedInvocations": [
    { "name": "add-mobile-sdk-android", "type": "skill" }
  ]
```
to:
```json
  "expectedInvocations": [
    { "name": "android-mobile-sdk", "type": "skill" }
  ]
```

The `domain` field stays `add-mobile-sdk-android` (eval domain identifier; need not match skill name).

- [ ] **Step 3: Update local `.env` if it exists**

Run:
```bash
test -f .env && grep "VIBES_SKILLS_DIR=" .env || echo "no local .env yet"
```

If `.env` exists, edit it so `VIBES_SKILLS_DIR` ends with `/skills` instead of `/.claude/skills`. Example:
```
VIBES_SKILLS_DIR=/Users/ben.zhang/Work/github/forcedotcom/SalesforceMobileSDK-Templates/skills
```

`.env` is gitignored — do not stage it.

- [ ] **Step 4: Verify**

Run:
```bash
grep "VIBES_SKILLS_DIR" .env.template
grep -A1 expectedInvocations eval/domains/add-mobile-sdk-android/eval.config.json
```
Expected:
```
# Absolute path to <repo>/skills (where android-mobile-sdk lives).
VIBES_SKILLS_DIR=
```
and
```
  "expectedInvocations": [
    { "name": "android-mobile-sdk", "type": "skill" }
```

- [ ] **Step 5: Do not commit yet** — Task 7 stages everything for Commit B together.

---

## Task 5: Verify gold files (and add `strings.xml`)

**Files:**
- Verify (no change): `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/build.gradle.kts`
- Verify (no change): `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/src/main/java/com/example/minapp/MainApplication.kt`
- Verify (no change): `gold/app/src/main/AndroidManifest.xml`, `bootconfig.xml`, `servers.xml`, `MainActivity.kt`
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/src/main/res/values/strings.xml`

Revised 2026-05-16: the original plan was to rewrite gold to match `MobileSync:13.2.0` + `MobileSyncSDKManager`. After Task 2's conflict resolution preserved `8d6bf00`'s base-SDK intent, the consolidated skill's Add-Mobile-SDK scenario teaches `SalesforceSDK:13.2.0` + `SalesforceSDKManager` — which is what the existing gold already says. So no rewrites are needed; only the new `strings.xml` is added.

- [ ] **Step 1: Verify existing gold matches the patched skill**

Run:
```bash
grep "SalesforceSDK:13.2.0" eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/build.gradle.kts
grep "SalesforceSDKManager" eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/src/main/java/com/example/minapp/MainApplication.kt
grep "com.salesforce.androidsdk.app.SalesforceSDKManager" eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/src/main/java/com/example/minapp/MainApplication.kt
```
Expected:
- build.gradle.kts grep prints `implementation("com.salesforce.mobilesdk:SalesforceSDK:13.2.0")`.
- MainApplication.kt SalesforceSDKManager grep prints both the import and the `initNative` call.
- The `com.salesforce.androidsdk.app.SalesforceSDKManager` grep matches the import line.

If any of these three checks fails, the gold is not actually consistent with `8d6bf00`'s intent — stop and surface to user before continuing. We may need to align gold and skill before going further.

- [ ] **Step 2: Create `gold/app/src/main/res/values/strings.xml`**

Full file contents:

```xml
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">minapp</string>
</resources>
```

- [ ] **Step 3: Verify the new gold file**

Run: `cat eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/src/main/res/values/strings.xml`
Expected: the resource block above.

- [ ] **Step 4: Do not commit yet.**

---

## Task 6: Bump seed-data Gradle/AGP/Kotlin and run a seed-only build sanity

**Files:**
- Modify: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/build.gradle.kts`
- Modify: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradle/wrapper/gradle-wrapper.properties`
- Modify: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradle.properties`

- [ ] **Step 1: Update `seed-data/build.gradle.kts`**

Full file contents (replaces the existing `8.12.0`/`1.9.24` classpath versions):

```kotlin
// Top-level build file where you can add configuration options common to all sub-projects/modules.
buildscript {
    repositories {
        google()
        mavenCentral()
    }
    dependencies {
        classpath("com.android.tools.build:gradle:9.1.1")
        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:2.3.20")
    }
}

allprojects {
    repositories {
        google()
        mavenCentral()
    }
}
```

- [ ] **Step 2: Update `seed-data/gradle/wrapper/gradle-wrapper.properties`**

Change just the `distributionUrl` line:

Before: `distributionUrl=https\://services.gradle.org/distributions/gradle-8.14.3-bin.zip`
After:  `distributionUrl=https\://services.gradle.org/distributions/gradle-9.4.1-bin.zip`

- [ ] **Step 3: Append AGP-9 compatibility flags to `seed-data/gradle.properties`**

Append three lines at the end of the file (preserving existing content):

```
android.nonTransitiveRClass=false
android.builtInKotlin=false
android.newDsl=false
```

- [ ] **Step 4: Verify the seed alone still builds**

Run:
```bash
rm -rf /tmp/seed-check
cp -R eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data /tmp/seed-check
cd /tmp/seed-check
./gradlew assembleDebug --no-daemon --console=plain
cd -
```

Expected: `BUILD SUCCESSFUL` in the gradle output. Build time will be longer than usual on the first run because Gradle 9.4.1 must be downloaded.

If the build fails:
- Read the error.
- Common AGP-9 fixes: ensure `compileSdk = 36` and `targetSdk = 36` already in `seed-data/app/build.gradle.kts` (they are — leave alone unless gradle complains otherwise); ensure `gradle.properties` flags from Step 3 are in place.
- Cross-check against `AndroidNativeKotlinTemplate/gradle.properties` and `AndroidNativeKotlinTemplate/build.gradle.kts` for additional flags.
- Iterate on `seed-data/`, NOT on gold or skill, until the seed builds.

- [ ] **Step 5: Do not commit yet.**

---

## Task 7: Move `CONTRIBUTING.md` and rewrite for the new layout

**Files:**
- Delete: `eval/domains/add-mobile-sdk-android/CONTRIBUTING.md`
- Create: `eval/CONTRIBUTING.md`

- [ ] **Step 1: Move the file**

Run: `git mv eval/domains/add-mobile-sdk-android/CONTRIBUTING.md eval/CONTRIBUTING.md`

- [ ] **Step 2: Replace its contents**

Open `eval/CONTRIBUTING.md` and replace the full contents with:

```markdown
# Contributing to the Eval Suite

This directory hosts evaluation domains for skills shipped from this repo. Each
domain measures whether a target skill produces the right output when invoked
by an agent. Pass/fail is decided by the domain's `hooks/post-test.ts`.

## Domain layout

Domains live under `eval/domains/<domain-name>/`. Today there is one:

- `add-mobile-sdk-android` — measures the **Add Mobile SDK** scenario inside
  the consolidated `skills/android-mobile-sdk` skill. It transforms an existing
  Kotlin Android app into one with Salesforce Mobile SDK authentication wired
  up. Pass/fail is `./gradlew assembleDebug` succeeding in the agent's
  output directory.

A new domain is created by adding a sibling directory with the same shape:
`eval.config.json`, `hooks/{pre,post}-test.ts`, and one or more
`datasets/<case-name>/` directories each containing `prompt.md`, `seed-data/`,
and (optionally) `gold/`.

---

## 0. Setup (one-time)

**Prerequisites**

- Node 20+
- JDK 17 (`java -version` should print 17.x)
- Android SDK with `compileSdk = 36` platform installed
  (`sdkmanager "platforms;android-36"`)
- `ANDROID_HOME` exported and pointing at the SDK
- Salesforce org access:
  ```
  sf org login web --instance-url <url> --alias mobile-eval-org
  ```

**Install dependencies**

```
npm install
```

**Configure credentials**

```
cp .env.template .env
npm run eval:setup        # interactive wizard (recommended)
# or fill in .env manually using the comments
```

You'll need:

- **Einstein API key** — request via `#genai-nonprod-api-key-requests`
  on Slack, or have the ADK team share the 1Password "lightning-gpt" vault.
- **LangSmith API key** — see adk-core's
  `docs/public/core/eval/evals-langsmith-setup.md`.
- **Agentforce VS Code extension VSIX** — download with
  `npm run eval:download-vsix`.

**Tell adk-eval where this repo's skills and domains live.**
Set both as absolute paths in `.env`:

- `VIBES_SKILLS_DIR` → `<repo>/skills` (where `android-mobile-sdk/SKILL.md` lives)
- `EVAL_DOMAINS_ROOT` → `<repo>/eval/domains`

Example, if you cloned this repo to `~/work/SalesforceMobileSDK-Templates`:

```
VIBES_SKILLS_DIR=/Users/yourname/work/SalesforceMobileSDK-Templates/skills
EVAL_DOMAINS_ROOT=/Users/yourname/work/SalesforceMobileSDK-Templates/eval/domains
```

**Verify the env**

```
npm run eval:validate-env
```

**Run the eval**

```
npm run eval:baseline   # agent without the skill loaded
npm run eval:skill      # agent with the skill loaded
npm run eval:both       # both, sequentially
```

## Choosing the model

`npm run eval:skill` runs against the Vibes/AFV surface. The model used by the
agent inside Vibes is selected by `VIBES_MODEL` in `.env`:

- Unset / absent → default GPT-5
- `VIBES_MODEL=claude-45-sonnet` → Claude 4.5 Sonnet

Note: `EINSTEIN_MODEL` does NOT control the Vibes-surface model — it's used by
other ADK paths. Editing it has no effect on `npm run eval:skill`.

When changing eval content (gold, seed, prompt, skill), validate against both
GPT-5 and Sonnet before considering the change shipped.

---

## 1. What the `add-mobile-sdk-android` domain evaluates

The skill modifies an existing Kotlin Android app to integrate Salesforce
Mobile SDK: edits `app/build.gradle.kts`, `AndroidManifest.xml`, and
`MainActivity.kt`; creates `MainApplication.kt`, `bootconfig.xml`,
`servers.xml`, and `strings.xml`. "Good" means: the resulting app builds
(`./gradlew assembleDebug` succeeds).

The pass/fail signal lives in `eval/domains/add-mobile-sdk-android/hooks/post-test.ts`.
The gold tree is for human reviewers and similarity scoring; it isn't
the source of truth and is NOT enforced by the post-test hook today.

## 2. Anatomy of a case

Each case lives in `datasets/<case-name>/` and has these parts:

- **`prompt.md`** — user-voice utterance the agent receives. Include the
  five prerequisites the skill asks for (app package, main activity,
  consumer key, callback URL, login host) so the agent doesn't need to
  ask follow-up questions an automated eval can't answer.
- **`seed-data/`** — a buildable Android project copied into the agent's
  workspace before each run. The agent operates on it. The canonical
  minimal seed is in `datasets/add-msdk-default/seed-data/`. **Verify
  your seed builds before treating it as a fixture: `cd seed-data &&
  ./gradlew assembleDebug`.**
- **`gold/`** — reference "after" files for similarity scoring and human
  diff review. The post-test hook does not enforce gold-file matching —
  a build that passes but diverges from gold is still a pass.

When to add a case-specific check vs. extend the shared hook: if the
check applies to *all* cases for this skill, put it in `hooks/post-test.ts`.
If it's specific to one case (e.g., a sandbox-host case wants to verify
`servers.xml` contains `test.salesforce.com`), add a per-case override —
patterns for that are TBD until the second case lands.

## 3. Three concrete recipes

### Recipe A: vary the prompt only (e.g., sandbox login host)

1. `cp -r datasets/add-msdk-default datasets/add-msdk-sandbox`
2. Edit `datasets/add-msdk-sandbox/prompt.md` — change `Login host:` to
   `https://test.salesforce.com`.
3. Edit `datasets/add-msdk-sandbox/gold/.../servers.xml` — change the
   `url=` attribute to `https://test.salesforce.com`.
4. Run `npm run eval:skill` and confirm the new case is picked up.
5. Commit.

### Recipe B: vary the starting project (e.g., app already has a custom Application)

1. `cp -r datasets/add-msdk-default datasets/add-msdk-existing-app-class`
2. Add a `MyApp.kt` to `seed-data/.../kotlin/...` and reference it in
   `seed-data/.../AndroidManifest.xml` via `android:name=".MyApp"`.
3. Decide what "correct skill behavior" means: does the skill replace
   `.MyApp`, or merge MSDK initialization into it? Update `gold/`
   accordingly.
4. **Verify the seed builds before checking in**:
   `cd seed-data && ./gradlew assembleDebug`.
5. If the case needs a check the shared hook doesn't have (e.g., "skill
   preserved the original `MyApp` class"), file a follow-up to add it
   to `hooks/post-test.ts`.
6. Commit.

### Recipe C: bootstrap a new domain (`add-mobile-sdk-ios`)

1. `cp -r eval/domains/add-mobile-sdk-android eval/domains/add-mobile-sdk-ios`
2. Update `eval.config.json` `domain` and `expectedInvocations` names.
   For iOS the skill name is `ios-mobile-sdk`.
3. Replace `seed-data/` with a minimal Xcode project (a `Podfile`, an
   `AppDelegate.swift`, a `.xcodeproj` directory, or use Swift Package
   Manager — match whatever the iOS skill expects).
4. Replace `gold/` with the iOS "after" files (`Podfile`,
   `AppDelegate.swift`, `Info.plist`).
5. Rewrite `hooks/post-test.ts`:
   - Replace `./gradlew assembleDebug` with
     `xcodebuild -project ... -scheme ... build` (or `swift build`).
   - Update env precheck: Xcode CLI tools instead of JDK + Android SDK.
6. Add an entry in the root `package.json` scripts:
   `"eval:ios:skill": "adk-eval --domain add-mobile-sdk-ios --protocol skill"`.
7. Add a section to this CONTRIBUTING.md describing the new domain.

## 4. Running locally

```
# Both protocols, default case:
npm run eval:both

# Just the structural + build check, without launching Vibes
# (handy when iterating on the hook):
#   pending — adk-eval --hook-only is a feature request; for now,
#   the post-test hook only runs after a real eval pass.
```

## 5. Authoring the gold tree

Recommended workflow:

1. Run `npm run eval:skill` once — this triggers the agent with the
   skill loaded.
2. Inspect the agent's output directory (path printed in the run log;
   typically under `eval/.runs/` or wherever `ctx.outputDir` points).
3. Copy the files the skill modified or created into `datasets/<case>/gold/`.
4. Sanity-diff against the existing gold tree if updating.

This is *seeding*, not validating. Don't trust the agent's output as
ground truth without reviewing it. The post-test hook is the validator.

## 6. Common mistakes

- **Committing `.env`** — never. `.gitignore` should already prevent it;
  if `git status` ever shows `.env`, stop and fix the gitignore.
- **Reusing someone else's `EINSTEIN_API_KEY`** — keys are per-user.
  Sharing them muddles attribution and breaks LangSmith filters.
- **LangSmith runs landing in the wrong project** — set
  `LANGCHAIN_PROJECT=mobile-msdk-android-evals` so your runs are
  filterable. Default in `.env.template`.
- **VSIX out of date** — re-run `npm run eval:download-vsix`
  periodically.
- **Forgetting to commit `gradle-wrapper.jar`** — without it, `gradlew`
  can't bootstrap on a fresh clone and the post-test hook fails with a
  confusing error.
- **Hardcoded paths in seed-data** — the seed is copied into a different
  workspace per run. Anything absolute breaks. Stick to relative paths
  or values like `applicationId = "com.example.minapp"`.
- **Gold files using a different package than the seed** — comparison
  fails on path mismatch even when the skill behaved correctly.
- **Mistaking environment failures for skill failures** — if
  `compile:assembleDebug` fails because `ANDROID_HOME` is unset, the
  skill is innocent. The env precheck should catch this; if it doesn't,
  fix the precheck.
- **Editing `EINSTEIN_MODEL` to switch Vibes-surface model** — wrong
  knob; use `VIBES_MODEL`.

## 7. Where to look when something's wrong

- **The LangSmith run** — `LANGCHAIN_PROJECT=mobile-msdk-android-evals`
  on the LangSmith dashboard. The full agent transcript and tool calls
  are there.
- **The captured `assembleDebug` output** — the post-test hook attaches
  the last 50 lines of build output to the `compile:assembleDebug`
  assertion message. Check the failing assertion message in LangSmith.
- **Pre-test warnings in stdout** — `hooks/pre-test.ts` warns about
  missing seed files or prompt keywords. These are warnings, not
  failures, but they almost always foretell a downstream failure.
```

- [ ] **Step 3: Verify the move**

Run:
```bash
git status
ls eval/CONTRIBUTING.md
ls eval/domains/add-mobile-sdk-android/CONTRIBUTING.md 2>&1
```
Expected:
- `git status` shows the rename (either as `renamed:` or as a delete + new file; `git diff --cached -M` will detect rename heuristics at commit time).
- `eval/CONTRIBUTING.md` exists.
- The old path errors with "No such file or directory".

- [ ] **Step 4: Do not commit yet.**

---

## Task 8: Iteration loop — `npm run eval:skill` until both models pass

**Files:** none modified up front. Iteration may modify any of:
- `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/**`
- `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/prompt.md`
- `skills/android-mobile-sdk/SKILL.md` (last resort)

This task does not produce a separate commit — its output is folded into Commit B in Task 9, except for skill edits which may split into Commit C (Task 10).

### Failure-triage decision tree (apply top-down on each failure)

1. **Pre-test hook warnings** (`[add-mobile-sdk-android:preTest] Missing seed file: …` or `Prompt missing expected keywords: …`) → fix `seed-data/` or `prompt.md`.
2. **Env precheck failure** (`env:jdk-17`, `env:android-home`, `env:android-platform-36` failed) → not a content problem. Stop, surface to user.
3. **`compile:assembleDebug` fails on the unmodified seed** (Step 4 of Task 6 already covered this; if it regresses here, agent likely deleted/renamed `gradlew`) → fix `seed-data/` or, if the agent is destroying it, tighten `prompt.md` ("do not delete or rename existing files").
4. **`compile:assembleDebug` fails on agent output, error references SDK API** (`unresolved reference: MobileSyncSDKManager`, `cannot find symbol initNative`) → skill bug. Edit `skills/android-mobile-sdk/SKILL.md`.
5. **`compile:assembleDebug` fails on agent output, error references AGP/Gradle DSL** → first try `seed-data/gradle.properties`. If the skill emits AGP-9-invalid DSL, fix the skill.
6. **`compile:assembleDebug` succeeds, gold differs** → not a failure (gold not enforced). No action.
7. **`compile:assembleDebug` fails on agent output, error references project structure** (agent renamed package, deleted `MainActivity.kt`, put `bootconfig.xml` in wrong dir) → tighten `prompt.md`. Skill change last resort.
8. **Agent never invoked the skill** (`expectedInvocations` mismatch in trace) → adjust prompt phrasing first; skill description as second resort.
9. **Anything else** (timeout, harness crash, langsmith error) → not skill/eval content. Surface to user.

### What "same failure" means (for the no-progress counter)

A run counts as no-progress when the failing `QualityCheckResult` from `post-test.ts` has both:
- the same `name` (e.g., `compile:assembleDebug`), AND
- a substantively identical `message` modulo paths and timestamps.

A different gradle error message at the same `name` is progress (the fix moved the build forward, even if it still fails). Reset the counter.

### Stop & escalate

- 5 consecutive no-progress runs on a single model.
- Two distinct skill edits required for the same model.
- Env precheck failure.
- Fix would require changing `post-test.ts`, `eval.config.json` schema, or framework code.

---

- [ ] **Step 1: Define the clean-env launcher**

The Vibes runner needs `ELECTRON_RUN_AS_NODE` unset and short paths for VS Code's IPC socket. Use this exact prefix for every `npm run eval:skill` invocation in this task:

```bash
env -i HOME=$HOME PATH=$PATH SHELL=$SHELL USER=$USER TERM=$TERM LANG=$LANG \
    ANDROID_HOME=$ANDROID_HOME JAVA_HOME=$JAVA_HOME \
    NODE_EXTRA_CA_CERTS=$NODE_EXTRA_CA_CERTS \
    NODE_TLS_REJECT_UNAUTHORIZED=$NODE_TLS_REJECT_UNAUTHORIZED \
    npm run eval:skill
```

Confirm `.env` has:
- `VIBES_USER_DATA_DIR=/tmp/vbe-ud`
- `VIBES_TEMP_ROOT=/tmp/vbe-tmp`

If not present, add them — they keep the IPC socket path under macOS's 103-char limit.

- [ ] **Step 2: Pass 1 — default model (GPT-5)**

In `.env`, ensure `VIBES_MODEL` is **unset or commented out**. Run:

```bash
env -i HOME=$HOME PATH=$PATH SHELL=$SHELL USER=$USER TERM=$TERM LANG=$LANG \
    ANDROID_HOME=$ANDROID_HOME JAVA_HOME=$JAVA_HOME \
    NODE_EXTRA_CA_CERTS=$NODE_EXTRA_CA_CERTS \
    NODE_TLS_REJECT_UNAUTHORIZED=$NODE_TLS_REJECT_UNAUTHORIZED \
    npm run eval:skill
```

Expected: a `compile:assembleDebug: BUILD SUCCESSFUL` line in the post-test results.

If failing, classify with the decision tree above, apply the fix, re-run. Track:
- last failure's `name` and `message`
- consecutive count of identical-failure runs

If consecutive count hits 5, stop and surface to user with:
- the failing prompt
- the agent's output diff (`diff -ru seed-data $outputDir` for the case)
- the gradle tail from the post-test message
- your classification + proposed next change

Repeat until: `BUILD SUCCESSFUL`.

- [ ] **Step 3: Pass 2 — Claude 4.5 Sonnet**

In `.env`, set:
```
VIBES_MODEL=claude-45-sonnet
```

Run the same command as Step 2.

Apply the same triage. Repeat until `BUILD SUCCESSFUL`.

- [ ] **Step 4: Pass 3 — regression check on default model**

In `.env`, remove or comment out `VIBES_MODEL` again.

Run the same command as Step 2.

Expected: still `BUILD SUCCESSFUL`. If it regresses, the Pass-2 fixes broke GPT-5; iterate again with the same triage. The work isn't done until Pass 3 is green AND, if it required new fixes, Pass 2 still passes after those.

- [ ] **Step 5: Catalogue what changed during iteration**

Run: `git status`

Expected non-iteration files (from Tasks 4–7):
```
modified: .env.template
modified: eval/domains/add-mobile-sdk-android/eval.config.json
new file: eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/src/main/res/values/strings.xml
modified: eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/build.gradle.kts
modified: eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradle.properties
modified: eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradle/wrapper/gradle-wrapper.properties
renamed:  eval/domains/add-mobile-sdk-android/CONTRIBUTING.md -> eval/CONTRIBUTING.md
```

(Note: `skills/android-mobile-sdk/SKILL.md` was edited as part of Commit A's conflict resolution and is already in-tree at this point — not a Commit B file.)

Iteration may have added:
- modifications to `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/prompt.md`
- modifications to `seed-data/` files beyond Step 1–3 of Task 6
- modifications to `skills/android-mobile-sdk/SKILL.md`

Decide for the SKILL.md changes:
- 0 lines changed → no Commit C; only Commit B.
- ≤ 30 lines changed and all in one scenario → fold into Commit B.
- > 30 lines, OR replaces a documented step, OR removes content → split into Commit C (Task 10).

Note this decision; you'll act on it in Task 9 / Task 10.

---

## Task 9: Stage and create Commit B

**Files:** all modifications from Tasks 4–8 except the optional skill split.

- [ ] **Step 1: Confirm intentional changes only**

Run: `git status`

Every line should be expected per Task 8 Step 5. If you see anything unexpected (e.g., edits to `.vibes-env/`, `.env`, `package.json`, `package-lock.json`), do NOT stage them; investigate first.

- [ ] **Step 2: Stage the eval changes**

Run:
```bash
git add .env.template
git add eval/CONTRIBUTING.md
git add -A eval/domains/add-mobile-sdk-android
```

The `-A` on the eval domain dir captures the rename (delete-old + add-new) for git's rename detection.

- [ ] **Step 3: If iteration produced *additional* skill edits beyond the conflict-resolution patch, decide whether to fold them in**

Note: the conflict-resolution edits to `skills/android-mobile-sdk/SKILL.md` from Task 2 are already in the merge commit (Commit A). This step only applies to **further** edits made during the Task 8 iteration loop.

Run: `git diff skills/android-mobile-sdk/SKILL.md`

If there is no diff, skip this step. If iteration produced ≤ 30 additional lines and the changes are coherent with the eval retarget:
```bash
git add skills/android-mobile-sdk/SKILL.md
```

Otherwise, leave it unstaged for Task 10.

- [ ] **Step 4: Verify nothing forbidden is staged**

Run: `git diff --cached --stat`

Expected: only the files listed under Task 8 Step 5, possibly plus `skills/android-mobile-sdk/SKILL.md`. NO `.env`, NO `.vibes-env/`, NO `.claude/settings.json`, NO `package*.json` unless intentional.

If anything forbidden is staged: `git restore --staged <path>`.

- [ ] **Step 5: Commit**

Run:
```bash
git commit -m "$(cat <<'EOF'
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
EOF
)"
```

- [ ] **Step 6: Verify**

Run: `git log --oneline -3`
Expected: top commit is the chore(eval) commit, second is the merge commit (Commit A), third is the spec commit.

Run: `git status`
Expected: clean except `.claude/settings.json` (untracked), and possibly `skills/android-mobile-sdk/SKILL.md` if Task 10 will commit it.

---

## Task 10: Optional Commit C — non-trivial skill edits

**Files:**
- Modify: `skills/android-mobile-sdk/SKILL.md` (only if Task 8 produced > 30 lines of skill changes or a step replacement)

Skip this task entirely if Task 9 already committed the skill change or no skill edits were needed.

- [ ] **Step 1: Confirm there is a skill diff to commit**

Run: `git status`
Expected (if this task applies): `modified: skills/android-mobile-sdk/SKILL.md`.

If clean: skip remaining steps.

- [ ] **Step 2: Re-read the skill diff with fresh eyes**

Run: `git diff skills/android-mobile-sdk/SKILL.md`

Confirm each change is justified by a specific failure pattern from Task 8. Note the failure mode and which model surfaced it — this goes in the commit message.

- [ ] **Step 3: Stage and commit**

Run:
```bash
git add skills/android-mobile-sdk/SKILL.md
git commit -m "$(cat <<'EOF'
fix(skill): <one-line summary of the change> in android-mobile-sdk Add-SDK scenario [W-22453398]

Failure mode: <e.g., MobileSyncSDKManager import path was wrong; agent's
build failed with "unresolved reference" until the import was corrected
to com.salesforce.androidsdk.mobilesync.app.MobileSyncSDKManager>.

Surfaced by: <GPT-5 / Claude 4.5 Sonnet / both> during eval iteration.

Verified: npm run eval:skill BUILD SUCCESSFUL for both default GPT-5 and
VIBES_MODEL=claude-45-sonnet.
EOF
)"
```

Replace the angle-bracket placeholders with actual content before running.

- [ ] **Step 4: Verify**

Run: `git log --oneline -4`
Expected: top commit is the fix(skill) commit, then chore(eval), then merge, then spec.

Run: `git status`
Expected: clean except `.claude/settings.json` (untracked).

---

## Task 11: Final verification

**Files:** none modified.

- [ ] **Step 1: Final eval run on both models, no edits in between**

This is a confidence check: re-run the eval against both models without touching anything, to confirm Commit B / Commit C produce a stable green.

Pass A (default GPT-5):
```bash
# .env: VIBES_MODEL unset/commented
env -i HOME=$HOME PATH=$PATH SHELL=$SHELL USER=$USER TERM=$TERM LANG=$LANG \
    ANDROID_HOME=$ANDROID_HOME JAVA_HOME=$JAVA_HOME \
    NODE_EXTRA_CA_CERTS=$NODE_EXTRA_CA_CERTS \
    NODE_TLS_REJECT_UNAUTHORIZED=$NODE_TLS_REJECT_UNAUTHORIZED \
    npm run eval:skill
```
Expected: `compile:assembleDebug: BUILD SUCCESSFUL`.

Pass B (Sonnet):
```bash
# .env: VIBES_MODEL=claude-45-sonnet
env -i HOME=$HOME PATH=$PATH SHELL=$SHELL USER=$USER TERM=$TERM LANG=$LANG \
    ANDROID_HOME=$ANDROID_HOME JAVA_HOME=$JAVA_HOME \
    NODE_EXTRA_CA_CERTS=$NODE_EXTRA_CA_CERTS \
    NODE_TLS_REJECT_UNAUTHORIZED=$NODE_TLS_REJECT_UNAUTHORIZED \
    npm run eval:skill
```
Expected: `compile:assembleDebug: BUILD SUCCESSFUL`.

If either fails here despite Task 8 ending green, something is non-deterministic. Surface to user before declaring done.

- [ ] **Step 2: Reset `VIBES_MODEL` for the next person**

In `.env`, comment out or remove `VIBES_MODEL` so the default state matches what `.env.template` expects.

- [ ] **Step 3: Confirm git state**

Run:
```bash
git log --oneline -5
git status
```
Expected:
- 3 to 5 commits since the spec commit: spec, merge (A), chore(eval) (B), optionally fix(skill) (C).
- Working tree clean except `.claude/settings.json` (untracked).

- [ ] **Step 4: Report to user**

Summarize:
- Number of commits added
- Whether Commit C was needed (and the failure mode it addressed)
- Total eval iterations needed for each model
- Anything noted as non-determinism, environment quirk, or future follow-up

Do NOT push to remote without explicit user approval — this branch is shared with origin.
