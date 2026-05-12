# `add-mobile-sdk-android` Eval Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up a working `adk-eval` evaluation for the `add-mobile-sdk-android` skill, with one test case that runs both `baseline` and `skill` protocols and validates the output by structural assertions plus `./gradlew assembleDebug`.

**Architecture:** New `eval/domains/add-mobile-sdk-android/` directory in this repo, modeled on adk-core's `permissionset` domain. A minimal Kotlin Android app under `seed-data/` is the "before" state copied into the agent's working dir each run. The agent edits it per the prompt; `post-test.ts` runs structural checks plus a real Gradle build to determine pass/fail. Configuration lives in a root-level `.env` (adk-eval's convention). adk-core is consumed as a published npm package — no source-level dependency.

**Tech Stack:** `@sfdc-internal/adk-eval` (npm), Node 20+, TypeScript hooks, Kotlin/Gradle Android seed app (AGP 8.12.0, Kotlin 1.9.24, Gradle 8.14.3, MobileSync 13.2.0 from the SKILL.md), JDK 17, Android SDK with `compileSdk 36`.

**Spec:** `docs/superpowers/specs/2026-05-12-add-mobile-sdk-android-eval-design.md`

**GUS work item:** W-22453398 — [MAGE Pro Code] - Onboard MSDK Skills to eval framework

---

## File Structure

| File | Responsibility |
|---|---|
| `package.json` | Repo-root npm config; `@sfdc-internal/adk-eval` devDep; `eval:*` scripts. |
| `.env.template` | Documented stub for adk-eval credentials and paths. Committed; the actual `.env` is gitignored. |
| `.gitignore` | Append: `.env`, `eval/.runs/`, `eval/output/`, `.gradle/`, `node_modules/` (if not already), `gradle-app.setting` etc. |
| `eval/domains/add-mobile-sdk-android/eval.config.json` | Domain manifest (protocols, hooks, expected invocations). |
| `eval/domains/add-mobile-sdk-android/CONTRIBUTING.md` | Per-domain contributor doc: setup, recipes, common mistakes. |
| `eval/domains/add-mobile-sdk-android/hooks/pre-test.ts` | Pre-flight logging + sanity warnings. No side effects. |
| `eval/domains/add-mobile-sdk-android/hooks/post-test.ts` | Authoritative pass/fail: env precheck → structural assertions → `./gradlew assembleDebug`. |
| `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/prompt.md` | User-voice prompt with all 5 prerequisites filled in. |
| `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/**` | Minimal buildable Kotlin Android app — the "before" state. |
| `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/**` | Reference "after" files for similarity scoring. |
| `tsconfig.json` | TypeScript config for the hooks (strict, ESM). |

**Files that change together live together.** Hooks live in the domain. Seed-data and gold live in the case directory. Repo-level config (env, package.json) is at root because adk-eval expects to find `.env` near `cwd`.

---

## Task 1: Repo-root scaffolding (package.json, tsconfig, gitignore)

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Modify: `.gitignore`

- [ ] **Step 1: Read current `.gitignore`**

```bash
cat .gitignore
```

Note what's already there so you don't duplicate entries.

- [ ] **Step 2: Append eval-specific entries to `.gitignore`**

Add at the end (idempotent — only add lines that aren't already present):

```
# adk-eval
.env
eval/.runs/
eval/output/
.gradle/
node_modules/
```

- [ ] **Step 3: Create `package.json` at repo root**

```json
{
  "name": "salesforce-mobile-sdk-templates-eval",
  "private": true,
  "version": "0.0.0",
  "description": "Eval harness for skills shipped from this repo (consumes @sfdc-internal/adk-eval).",
  "scripts": {
    "eval:setup": "adk-eval --init",
    "eval:validate-env": "adk-eval --validate-env",
    "eval:download-vsix": "adk-eval --download-vsix",
    "eval:baseline": "adk-eval --domain add-mobile-sdk-android --protocol baseline",
    "eval:skill": "adk-eval --domain add-mobile-sdk-android --protocol skill",
    "eval:both": "npm run eval:baseline && npm run eval:skill"
  },
  "devDependencies": {
    "@sfdc-internal/adk-eval": "latest",
    "typescript": "^5.4.0",
    "@types/node": "^20.0.0"
  }
}
```

Note: `"latest"` is intentional for the first install. Pin to the resolved version after Task 2.

- [ ] **Step 4: Create `tsconfig.json` at repo root**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "Bundler",
    "esModuleInterop": true,
    "strict": true,
    "skipLibCheck": true,
    "resolveJsonModule": true,
    "allowSyntheticDefaultImports": true,
    "isolatedModules": true,
    "noEmit": true
  },
  "include": ["eval/**/*.ts"]
}
```

- [ ] **Step 5: Commit**

```bash
git add package.json tsconfig.json .gitignore
git commit -m "chore: scaffold eval harness at repo root (package.json, tsconfig, gitignore) [W-22453398]"
```

---

## Task 2: Install adk-eval and pin version

**Files:**
- Modify: `package.json` (pin resolved version)
- Create: `package-lock.json` (npm output)

- [ ] **Step 1: Install dependencies**

```bash
npm install
```

Expected: dependencies install; `node_modules/` and `package-lock.json` created. If install fails because `@sfdc-internal/adk-eval` is on an internal registry, configure `npm config set @sfdc-internal:registry <internal-registry-url>` first (check with the team — likely an Artifactory URL).

- [ ] **Step 2: Read the resolved version from `node_modules/@sfdc-internal/adk-eval/package.json`**

```bash
node -p "require('./node_modules/@sfdc-internal/adk-eval/package.json').version"
```

Expected: prints the installed version (e.g., `1.4.2`).

- [ ] **Step 3: Pin the version in `package.json`**

Replace `"@sfdc-internal/adk-eval": "latest"` with `"@sfdc-internal/adk-eval": "^<resolved-version>"` (e.g., `"^1.4.2"`).

- [ ] **Step 4: Re-run install to verify the pin works**

```bash
npm install
```

Expected: no version downgrade or unexpected change.

- [ ] **Step 5: Verify the CLI is on PATH**

```bash
npx adk-eval --help
```

Expected: prints the adk-eval help text. **Capture the output and read it carefully** — confirm whether `EVAL_DOMAINS_ROOT` is an env var or a `--domains-root`-style flag (open item #1 in the spec). If it's a flag, update Task 4's `package.json` scripts accordingly. Note the finding in the commit message.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json
git commit -m "chore: pin @sfdc-internal/adk-eval and verify CLI [W-22453398]"
```

If you discovered the EVAL_DOMAINS_ROOT mechanism, add a sentence to the body of the commit so future readers know.

---

## Task 3: `.env.template` and adk-eval init smoke test

**Files:**
- Create: `.env.template`

- [ ] **Step 1: Create `.env.template`**

```
# Eval Environment for SalesforceMobileSDK-Templates
#
# Quick start:  npm run eval:setup     (interactive wizard)
# Manual setup: cp .env.template .env  and fill in the values below.

# -- Credentials (required) ---------------------------------------------------

# Einstein LLM Gateway API key.
# Request via Slack #genai-nonprod-api-key-requests, or ask the ADK team
# to share the 1Password "lightning-gpt" vault with you.
EINSTEIN_API_KEY=

# LangSmith API key for eval tracing and scoring.
# See adk-core docs/public/core/eval/evals-langsmith-setup.md for setup.
LANGCHAIN_API_KEY=

# -- Paths (required) ---------------------------------------------------------

# Absolute path to the Agentforce Einstein GPT .vsix file.
# Download with: npm run eval:download-vsix
VIBES_VSIX_PATH=

# Absolute path to <repo>/.claude/skills (where add-mobile-sdk-android lives).
VIBES_SKILLS_DIR=

# Absolute path to <repo>/eval/domains.
EVAL_DOMAINS_ROOT=

# Path to a directory containing rule definitions (.md files).
# We don't ship rules; point at any folder you own (can be empty).
VIBES_RULES_DIR=

# -- Salesforce org (required) ------------------------------------------------

# Org username. Authenticate first:
#   sf org login web --instance-url <url> --alias mobile-eval-org
SF_TARGET_ORG=

# -- Defaults (override only if you know why) --------------------------------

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

- [ ] **Step 2: Verify `.env` is gitignored**

```bash
git check-ignore -v .env
```

Expected: prints the `.gitignore` line that excludes `.env` (e.g., `.gitignore:N:.env	.env`).

- [ ] **Step 3: Smoke-test the env loader (without real credentials)**

```bash
cp .env.template .env
# Fill placeholders with junk values just to test the loader is wired:
sed -i.bak 's/EINSTEIN_API_KEY=/EINSTEIN_API_KEY=test-key/' .env
sed -i.bak "s|VIBES_SKILLS_DIR=|VIBES_SKILLS_DIR=$(pwd)/.claude/skills|" .env
sed -i.bak "s|EVAL_DOMAINS_ROOT=|EVAL_DOMAINS_ROOT=$(pwd)/eval/domains|" .env
rm -f .env.bak
npx adk-eval --validate-env
```

Expected: `--validate-env` runs without "env file not found" errors. It will *probably* fail because credentials are placeholders, but the failure mode tells you the loader works.

- [ ] **Step 4: Delete the placeholder `.env`**

```bash
rm .env
```

This avoids accidentally committing it; contributors fill it in themselves later.

- [ ] **Step 5: Commit**

```bash
git add .env.template
git commit -m "chore: add .env.template for adk-eval [W-22453398]"
```

---

## Task 4: Domain manifest (`eval.config.json`)

**Files:**
- Create: `eval/domains/add-mobile-sdk-android/eval.config.json`

- [ ] **Step 1: Create the directory and config**

```bash
mkdir -p eval/domains/add-mobile-sdk-android
```

Then write `eval/domains/add-mobile-sdk-android/eval.config.json`:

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

- [ ] **Step 2: Verify the JSON is well-formed**

```bash
python3 -m json.tool eval/domains/add-mobile-sdk-android/eval.config.json > /dev/null && echo "valid JSON"
```

Expected: `valid JSON`.

- [ ] **Step 3: Commit**

```bash
git add eval/domains/add-mobile-sdk-android/eval.config.json
git commit -m "feat: add eval.config.json for add-mobile-sdk-android domain [W-22453398]"
```

---

## Task 5: Build the minimal Kotlin Android seed app — root files

**Files:**
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/build.gradle.kts`
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/settings.gradle.kts`
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradle.properties`
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradle/wrapper/gradle-wrapper.properties`
- Copy:   `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradle/wrapper/gradle-wrapper.jar`
- Copy:   `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradlew`
- Copy:   `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradlew.bat`

**Versions are aligned with `AndroidNativeKotlinTemplate` so MobileSync 13.2.0 (per SKILL.md) will resolve cleanly.**

- [ ] **Step 1: Create the seed-data directory tree**

```bash
SEED=eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data
mkdir -p "$SEED/gradle/wrapper"
mkdir -p "$SEED/app/src/main/kotlin/com/example/minapp"
mkdir -p "$SEED/app/src/main/res/values"
```

- [ ] **Step 2: Create `seed-data/build.gradle.kts` (root project)**

```kotlin
buildscript {
    repositories {
        google()
        mavenCentral()
    }

    dependencies {
        classpath("com.android.tools.build:gradle:8.12.0")
        classpath("org.jetbrains.kotlin:kotlin-gradle-plugin:1.9.24")
    }
}

allprojects {
    repositories {
        google()
        mavenCentral()
    }
}
```

- [ ] **Step 3: Create `seed-data/settings.gradle.kts`**

```kotlin
rootProject.name = "minapp"

include(":app")
```

- [ ] **Step 4: Create `seed-data/gradle.properties`**

```
android.useAndroidX=true
kotlin.code.style=official
org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
```

- [ ] **Step 5: Copy the gradle wrapper from `AndroidNativeKotlinTemplate`**

```bash
SEED=eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data
cp AndroidNativeKotlinTemplate/gradle/wrapper/gradle-wrapper.jar "$SEED/gradle/wrapper/"
cp AndroidNativeKotlinTemplate/gradle/wrapper/gradle-wrapper.properties "$SEED/gradle/wrapper/"
cp AndroidNativeKotlinTemplate/gradlew "$SEED/"
cp AndroidNativeKotlinTemplate/gradlew.bat "$SEED/"
chmod +x "$SEED/gradlew"
```

- [ ] **Step 6: Verify wrapper properties point at Gradle 8.14.3**

```bash
grep distributionUrl eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/gradle/wrapper/gradle-wrapper.properties
```

Expected: `distributionUrl=https\://services.gradle.org/distributions/gradle-8.14.3-bin.zip`.

- [ ] **Step 7: Commit**

```bash
git add eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/
git commit -m "feat: seed-data root (gradle wrapper, build/settings/properties) [W-22453398]"
```

---

## Task 6: Build the minimal Kotlin Android seed app — app module

**Files:**
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/app/build.gradle.kts`
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/app/src/main/AndroidManifest.xml`
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/app/src/main/kotlin/com/example/minapp/MainActivity.kt`
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/app/src/main/res/values/strings.xml`
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/app/src/main/res/values/themes.xml`

- [ ] **Step 1: Create `app/build.gradle.kts`**

```kotlin
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.example.minapp"

    compileSdk = 36

    defaultConfig {
        applicationId = "com.example.minapp"
        minSdk = 28
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
    }

    buildTypes {
        debug { }
    }
}

repositories {
    google()
    mavenCentral()
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
}

kotlin {
    jvmToolchain(17)
}
```

- [ ] **Step 2: Create `app/src/main/AndroidManifest.xml`**

```xml
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <application
        android:label="@string/app_name"
        android:theme="@style/AppTheme">

        <activity
            android:name=".MainActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

    </application>

</manifest>
```

Note: no `android:name` on `<application>` — the skill is supposed to add `.MainApplication`.

- [ ] **Step 3: Create `MainActivity.kt`**

```kotlin
package com.example.minapp

import android.os.Bundle
import android.view.Gravity
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val label = TextView(this).apply {
            text = "Hello"
            gravity = Gravity.CENTER
            textSize = 18f
        }
        setContentView(label)
    }
}
```

Note: extends `AppCompatActivity` — the skill is supposed to change this to `SalesforceActivity`.

- [ ] **Step 4: Create `app/src/main/res/values/strings.xml`**

```xml
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">minapp</string>
</resources>
```

- [ ] **Step 5: Create `app/src/main/res/values/themes.xml`**

```xml
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.DayNight.NoActionBar" />
</resources>
```

- [ ] **Step 6: Verify the seed app builds before treating it as a fixture**

```bash
cd eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data
./gradlew assembleDebug --no-daemon
cd -
```

Expected: `BUILD SUCCESSFUL`. If it fails, the seed is broken — stop and fix before continuing. Common failure modes: wrong `compileSdk` not installed locally (run `sdkmanager "platforms;android-36"`), missing `ANDROID_HOME`, JDK not 17.

- [ ] **Step 7: Commit**

```bash
git add eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/seed-data/app/
git commit -m "feat: minimal Kotlin app module for seed-data (verified buildable) [W-22453398]"
```

---

## Task 7: Author the prompt

**Files:**
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/prompt.md`

- [ ] **Step 1: Create `prompt.md`**

```
Add the Salesforce Mobile SDK to this Android Kotlin app.

- App package: com.example.minapp
- Main activity: MainActivity
- Consumer Key: 3MVG9_PLACEHOLDER_CONSUMER_KEY
- Callback URL: msdkapp://oauth/success
- Login host: https://login.salesforce.com
```

- [ ] **Step 2: Commit**

```bash
git add eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/prompt.md
git commit -m "feat: prompt.md for add-msdk-default case [W-22453398]"
```

---

## Task 8: Author the gold tree

**Files:**
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/build.gradle.kts`
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/src/main/AndroidManifest.xml`
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/src/main/kotlin/com/example/minapp/MainActivity.kt`
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/src/main/kotlin/com/example/minapp/MainApplication.kt`
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/src/main/res/values/bootconfig.xml`
- Create: `eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/app/src/main/res/xml/servers.xml`

The gold tree contains *only* the files the skill modifies or creates — not the entire project. The runner's similarity scorer compares same-relative-path files in the agent output.

- [ ] **Step 1: Create the gold directory tree**

```bash
GOLD=eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold
mkdir -p "$GOLD/app/src/main/kotlin/com/example/minapp"
mkdir -p "$GOLD/app/src/main/res/values"
mkdir -p "$GOLD/app/src/main/res/xml"
```

- [ ] **Step 2: Create `gold/app/build.gradle.kts`** (modified — adds MobileSync + SDK packaging)

```kotlin
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.example.minapp"

    compileSdk = 36

    defaultConfig {
        applicationId = "com.example.minapp"
        minSdk = 28
        targetSdk = 36
        versionCode = 1
        versionName = "1.0"
    }

    buildTypes {
        debug { }
    }

    buildFeatures {
        aidl = true
        renderScript = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += setOf(
                "META-INF/LICENSE",
                "META-INF/LICENSE.txt",
                "META-INF/DEPENDENCIES",
                "META-INF/NOTICE"
            )
        }
    }
}

repositories {
    google()
    mavenCentral()
}

dependencies {
    implementation("com.salesforce.mobilesdk:MobileSync:13.2.0")
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
}

kotlin {
    jvmToolchain(17)
}
```

- [ ] **Step 3: Create `gold/app/src/main/AndroidManifest.xml`** (modified — adds `.MainApplication` and SDK theme)

```xml
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <application
        android:name=".MainApplication"
        android:icon="@drawable/sf__icon"
        android:label="@string/app_name"
        android:theme="@style/SalesforceSDK">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:theme="@style/SalesforceSDK">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

    </application>

</manifest>
```

- [ ] **Step 4: Create `gold/.../MainApplication.kt`** (new)

```kotlin
package com.example.minapp

import android.app.Application
import com.salesforce.androidsdk.mobilesync.app.MobileSyncSDKManager

class MainApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        MobileSyncSDKManager.initNative(applicationContext, MainActivity::class.java)
    }
}
```

- [ ] **Step 5: Create `gold/.../MainActivity.kt`** (modified — extends `SalesforceActivity`)

```kotlin
package com.example.minapp

import android.os.Bundle
import android.view.Gravity
import android.widget.TextView
import com.salesforce.androidsdk.rest.RestClient
import com.salesforce.androidsdk.ui.SalesforceActivity

class MainActivity : SalesforceActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val label = TextView(this).apply {
            text = "Mobile SDK ready"
            gravity = Gravity.CENTER
            textSize = 18f
        }
        setContentView(label)
    }

    override fun onResume(client: RestClient?) {
        // Called after successful login. client is non-null when logged in.
    }
}
```

- [ ] **Step 6: Create `gold/.../res/values/bootconfig.xml`** (new)

```xml
<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="remoteAccessConsumerKey">3MVG9_PLACEHOLDER_CONSUMER_KEY</string>
    <string name="oauthRedirectURI">msdkapp://oauth/success</string>
</resources>
```

- [ ] **Step 7: Create `gold/.../res/xml/servers.xml`** (new)

```xml
<?xml version="1.0" encoding="utf-8"?>
<servers>
    <server name="Default" url="https://login.salesforce.com" />
</servers>
```

- [ ] **Step 8: Commit**

```bash
git add eval/domains/add-mobile-sdk-android/datasets/add-msdk-default/gold/
git commit -m "feat: gold files for add-msdk-default case [W-22453398]"
```

---

## Task 9: Pre-test hook

**Files:**
- Create: `eval/domains/add-mobile-sdk-android/hooks/pre-test.ts`

- [ ] **Step 1: Create the hooks directory**

```bash
mkdir -p eval/domains/add-mobile-sdk-android/hooks
```

- [ ] **Step 2: Create `pre-test.ts`**

```ts
/**
 * preTest hook for the add-mobile-sdk-android domain.
 *
 * Logs context and warns on misconfigured cases. No side effects.
 */

import type { PreTestHookContext } from '@sfdc-internal/adk-eval';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const REQUIRED_SEED_FILES = [
  'app/build.gradle.kts',
  'app/src/main/AndroidManifest.xml',
  'gradlew',
  'settings.gradle.kts',
];

const REQUIRED_PROMPT_KEYWORDS = [
  'mobile sdk',
  'package',
  'consumer key',
  'callback',
  'login host',
];

export default async function prepareAddMobileSdkAndroid(
  ctx: PreTestHookContext,
): Promise<void> {
  console.log(`[add-mobile-sdk-android:preTest] ${ctx.testCaseName}`);
  console.log(`[add-mobile-sdk-android:preTest] Domain dir: ${ctx.domainDir}`);

  // Verify seed-data has a buildable starting point
  const caseDir = join(ctx.domainDir, 'datasets', ctx.testCaseName);
  const seedDir = join(caseDir, 'seed-data');
  for (const rel of REQUIRED_SEED_FILES) {
    const full = join(seedDir, rel);
    if (!existsSync(full)) {
      console.warn(
        `[add-mobile-sdk-android:preTest] Missing seed file: ${rel} ` +
          `(expected at ${full}). Case may fail to build.`,
      );
    }
  }

  // Light prompt sanity
  const promptLower = ctx.prompt.toLowerCase();
  const missing = REQUIRED_PROMPT_KEYWORDS.filter((kw) => !promptLower.includes(kw));
  if (missing.length > 0) {
    console.warn(
      `[add-mobile-sdk-android:preTest] Prompt missing expected keywords: ` +
        missing.join(', ') +
        '. Skill may not have enough context to proceed without follow-up.',
    );
  }

  console.log(`[add-mobile-sdk-android:preTest] ${ctx.testCaseName} ready`);
}
```

- [ ] **Step 3: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors. If `PreTestHookContext` doesn't have `.domainDir` or `.testCaseName` properties (the type may differ across adk-eval versions), inspect `node_modules/@sfdc-internal/adk-eval/dist-bundle/index.d.ts` and adapt the field names. Update this plan inline if you do.

- [ ] **Step 4: Commit**

```bash
git add eval/domains/add-mobile-sdk-android/hooks/pre-test.ts
git commit -m "feat: pre-test hook for add-mobile-sdk-android [W-22453398]"
```

---

## Task 10: Post-test hook — environment precheck

**Files:**
- Create: `eval/domains/add-mobile-sdk-android/hooks/post-test.ts` (initial structure with env precheck)

This task creates the file with just the env precheck and a stub return. Tier 1 + Tier 2 are added in Tasks 11 and 12.

- [ ] **Step 1: Create `post-test.ts` with env precheck**

```ts
/**
 * postTest hook for the add-mobile-sdk-android domain.
 *
 * Authoritative pass/fail. Two tiers:
 *   1. Structural assertions on generated files.
 *   2. ./gradlew assembleDebug in the agent's output dir.
 * Plus an env precheck that fails fast with a clear message
 * when the host isn't configured for Android builds.
 */

import type { PostTestHookContext, HookAssertionResult } from '@sfdc-internal/adk-eval';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export default async function validateAddMobileSdkAndroid(
  ctx: PostTestHookContext,
): Promise<HookAssertionResult[]> {
  const results: HookAssertionResult[] = [];

  // ---- Env precheck -------------------------------------------------------
  results.push(...checkEnvironment());
  if (results.some((r) => !r.passed)) {
    // Don't bother running structural checks or gradle if env is broken.
    return results;
  }

  // Tier 1 + Tier 2 added in subsequent tasks.

  return results;
}

// ---------------------------------------------------------------------------
// Environment precheck
// ---------------------------------------------------------------------------

function checkEnvironment(): HookAssertionResult[] {
  const results: HookAssertionResult[] = [];

  // JDK 17
  let jdkOk = false;
  let jdkMessage = 'java not on PATH';
  try {
    const out = execSync('java -version 2>&1', { encoding: 'utf-8' });
    const m = out.match(/version "(\d+)/);
    if (m && Number(m[1]) >= 17) {
      jdkOk = true;
      jdkMessage = `JDK ${m[1]} detected`;
    } else {
      jdkMessage = `JDK >= 17 required; found: ${out.split('\n')[0]}`;
    }
  } catch {
    /* jdkOk stays false */
  }
  results.push({
    name: 'env:jdk-17',
    passed: jdkOk,
    message: jdkMessage,
    severity: 'error',
  });

  // ANDROID_HOME
  const androidHome = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  const androidHomeOk = !!androidHome && existsSync(androidHome);
  results.push({
    name: 'env:android-home',
    passed: androidHomeOk,
    message: androidHomeOk
      ? `ANDROID_HOME=${androidHome}`
      : 'ANDROID_HOME (or ANDROID_SDK_ROOT) is unset or points at a non-existent directory',
    severity: 'error',
  });

  // compileSdk 36 platform installed
  if (androidHomeOk) {
    const platform36 = join(androidHome!, 'platforms', 'android-36');
    const platformOk = existsSync(platform36);
    results.push({
      name: 'env:android-platform-36',
      passed: platformOk,
      message: platformOk
        ? 'android-36 platform installed'
        : `Missing ${platform36}. Run: sdkmanager "platforms;android-36"`,
      severity: 'error',
    });
  }

  return results;
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add eval/domains/add-mobile-sdk-android/hooks/post-test.ts
git commit -m "feat: post-test hook env precheck [W-22453398]"
```

---

## Task 11: Post-test hook — Tier 1 structural assertions

**Files:**
- Modify: `eval/domains/add-mobile-sdk-android/hooks/post-test.ts`

- [ ] **Step 1: Add the structural-assertion helpers and call site**

Replace the placeholder comment `// Tier 1 + Tier 2 added in subsequent tasks.` with:

```ts
  // ---- Tier 1: Structural assertions --------------------------------------
  results.push(...checkStructuralAssertions(ctx));
```

Then append the helpers below the existing `checkEnvironment` function (still inside the same file, at module level):

```ts
// ---------------------------------------------------------------------------
// Tier 1: Structural assertions on generated files
// ---------------------------------------------------------------------------

function checkStructuralAssertions(ctx: PostTestHookContext): HookAssertionResult[] {
  const results: HookAssertionResult[] = [];
  const findFile = (predicate: (path: string) => boolean) =>
    ctx.generatedFiles.find((f) => predicate(f.path));

  // build.gradle.kts contains MobileSync dependency
  const gradleFile = findFile((p) => p.endsWith('app/build.gradle.kts'));
  results.push({
    name: 'structural:mobilesync-dep',
    passed: !!gradleFile && /com\.salesforce\.mobilesdk:MobileSync:13\./.test(gradleFile.content),
    message: gradleFile
      ? 'app/build.gradle.kts: MobileSync 13.x dependency check'
      : 'app/build.gradle.kts not found in generated output',
    severity: 'error',
  });

  // AndroidManifest.xml has android:name=".MainApplication"
  const manifest = findFile((p) => p.endsWith('app/src/main/AndroidManifest.xml'));
  results.push({
    name: 'structural:manifest-application-name',
    passed: !!manifest && /android:name="\.MainApplication"/.test(manifest.content),
    message: manifest
      ? 'AndroidManifest.xml: android:name=".MainApplication" check'
      : 'AndroidManifest.xml not found in generated output',
    severity: 'error',
  });

  // MainApplication.kt exists and calls initNative
  const mainApp = findFile((p) => /MainApplication\.kt$/.test(p));
  results.push({
    name: 'structural:main-application-init-native',
    passed: !!mainApp && /MobileSyncSDKManager\.initNative\s*\(/.test(mainApp.content),
    message: mainApp
      ? 'MainApplication.kt: MobileSyncSDKManager.initNative() check'
      : 'MainApplication.kt not found in generated output',
    severity: 'error',
  });

  // MainActivity.kt extends SalesforceActivity
  const mainAct = findFile((p) => /MainActivity\.kt$/.test(p));
  results.push({
    name: 'structural:main-activity-superclass',
    passed: !!mainAct && /:\s*SalesforceActivity\s*\(\s*\)/.test(mainAct.content),
    message: mainAct
      ? 'MainActivity.kt: extends SalesforceActivity check'
      : 'MainActivity.kt not found in generated output',
    severity: 'error',
  });

  // bootconfig.xml exists with required entries
  const bootconfig = findFile((p) => p.endsWith('res/values/bootconfig.xml'));
  const bootconfigOk =
    !!bootconfig &&
    /<string\s+name="remoteAccessConsumerKey">/.test(bootconfig.content) &&
    /<string\s+name="oauthRedirectURI">/.test(bootconfig.content);
  results.push({
    name: 'structural:bootconfig',
    passed: bootconfigOk,
    message: bootconfig
      ? 'bootconfig.xml: remoteAccessConsumerKey + oauthRedirectURI check'
      : 'bootconfig.xml not found in generated output',
    severity: 'error',
  });

  // servers.xml exists with a <server element
  const servers = findFile((p) => p.endsWith('res/xml/servers.xml'));
  results.push({
    name: 'structural:servers',
    passed: !!servers && /<server\b/.test(servers.content),
    message: servers
      ? 'servers.xml: <server> element check'
      : 'servers.xml not found in generated output',
    severity: 'error',
  });

  return results;
}
```

- [ ] **Step 2: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors. If `ctx.generatedFiles` doesn't exist or has a different shape, inspect the type from `node_modules/@sfdc-internal/adk-eval/dist-bundle/index.d.ts` (look at how `permissionset/hooks/post-test.ts` consumed it earlier in adk-core for confirmation: `ctx.generatedFiles[].path` and `.content`). Adapt this code to the actual shape and update the plan inline.

- [ ] **Step 3: Commit**

```bash
git add eval/domains/add-mobile-sdk-android/hooks/post-test.ts
git commit -m "feat: post-test Tier 1 structural assertions [W-22453398]"
```

---

## Task 12: Post-test hook — Tier 2 `./gradlew assembleDebug`

**Files:**
- Modify: `eval/domains/add-mobile-sdk-android/hooks/post-test.ts`

- [ ] **Step 1: Add the gradle build call site**

Right after the structural-assertion call in the main function, add:

```ts
  // ---- Tier 2: Real Gradle build ------------------------------------------
  // Skip Tier 2 if Tier 1 already failed catastrophically (no files at all).
  const anyStructuralPassed = results
    .filter((r) => r.name.startsWith('structural:'))
    .some((r) => r.passed);
  if (anyStructuralPassed) {
    results.push(await runGradleAssembleDebug(ctx));
  } else {
    results.push({
      name: 'compile:assembleDebug',
      passed: false,
      message: 'Skipped — no structural checks passed; nothing to build',
      severity: 'error',
    });
  }
```

- [ ] **Step 2: Add the `runGradleAssembleDebug` helper at module scope**

Append to the end of `post-test.ts`:

```ts
// ---------------------------------------------------------------------------
// Tier 2: ./gradlew assembleDebug
// ---------------------------------------------------------------------------

import { spawn } from 'node:child_process';

const GRADLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes

async function runGradleAssembleDebug(
  ctx: PostTestHookContext,
): Promise<HookAssertionResult> {
  const workdir = ctx.outputDir;
  const gradlew = join(workdir, 'gradlew');

  if (!existsSync(gradlew)) {
    return {
      name: 'compile:assembleDebug',
      passed: false,
      message: `gradlew not found at ${gradlew} — agent likely deleted or moved seed files`,
      severity: 'error',
    };
  }

  return new Promise((resolve) => {
    const child = spawn(gradlew, ['assembleDebug', '--no-daemon', '--console=plain'], {
      cwd: workdir,
      env: process.env,
    });
    const chunks: string[] = [];
    child.stdout.on('data', (d) => chunks.push(d.toString()));
    child.stderr.on('data', (d) => chunks.push(d.toString()));

    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve({
        name: 'compile:assembleDebug',
        passed: false,
        message:
          `Timed out after ${GRADLE_TIMEOUT_MS / 1000}s. ` +
          `Last output:\n${tail(chunks.join(''), 50)}`,
        severity: 'error',
      });
    }, GRADLE_TIMEOUT_MS);

    child.on('close', (code) => {
      clearTimeout(timer);
      const passed = code === 0;
      resolve({
        name: 'compile:assembleDebug',
        passed,
        message: passed
          ? 'BUILD SUCCESSFUL'
          : `Exit code ${code}. Last output:\n${tail(chunks.join(''), 50)}`,
        severity: 'error',
      });
    });
  });
}

function tail(s: string, lines: number): string {
  const arr = s.split('\n');
  return arr.slice(Math.max(0, arr.length - lines)).join('\n');
}
```

- [ ] **Step 3: Move the `import { spawn }` line up to the top of the file with the other imports**

The TypeScript compiler will accept inline imports, but convention is top-of-file. Cut the `import { spawn } from 'node:child_process';` line from inside the file and merge it with the existing `import { execSync } from 'node:child_process';` at the top:

```ts
import { execSync, spawn } from 'node:child_process';
```

- [ ] **Step 4: Type-check**

```bash
npx tsc --noEmit
```

Expected: no errors. If `ctx.outputDir` doesn't exist on `PostTestHookContext`, inspect the type and adapt — the workdir might be exposed as `ctx.testCaseDir`, `ctx.workspaceDir`, or similar. Update the plan inline.

- [ ] **Step 5: Commit**

```bash
git add eval/domains/add-mobile-sdk-android/hooks/post-test.ts
git commit -m "feat: post-test Tier 2 assembleDebug build [W-22453398]"
```

---

## Task 13: Author the contributor doc

**Files:**
- Create: `eval/domains/add-mobile-sdk-android/CONTRIBUTING.md`

- [ ] **Step 1: Create `CONTRIBUTING.md`**

```markdown
# Contributing to the `add-mobile-sdk-android` Eval Domain

This domain measures whether the `add-mobile-sdk-android` skill (at
`.claude/skills/add-mobile-sdk-android/SKILL.md`) produces a working
Mobile SDK integration when invoked by an agent. Pass/fail is decided by
`hooks/post-test.ts`: structural assertions on the generated files plus
a real `./gradlew assembleDebug` in the agent's output directory.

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

- `VIBES_SKILLS_DIR` → `<repo>/.claude/skills`
- `EVAL_DOMAINS_ROOT` → `<repo>/eval/domains`

Example, if you cloned this repo to `~/work/SalesforceMobileSDK-Templates`:

```
VIBES_SKILLS_DIR=/Users/yourname/work/SalesforceMobileSDK-Templates/.claude/skills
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

---

## 1. What this evaluates

The skill modifies an existing Kotlin Android app to integrate Salesforce
Mobile SDK: edits `build.gradle.kts`, `AndroidManifest.xml`,
`MainActivity.kt`; creates `MainApplication.kt`, `bootconfig.xml`,
`servers.xml`. "Good" means: the resulting app builds (`./gradlew
assembleDebug` succeeds) and the generated files contain the right MSDK
plumbing.

The pass/fail signal lives in the post-test hook. The gold tree is for
human reviewers and similarity scoring; it isn't the source of truth.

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
  diff review. You don't need gold files for things the post-test hook
  fully covers, but they help debug regressions.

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
3. Replace `seed-data/` with a minimal Xcode project (a `Podfile`, an
   `AppDelegate.swift`, a `.xcodeproj` directory, or use Swift Package
   Manager — match whatever the iOS skill expects).
4. Replace `gold/` with the iOS "after" files (`Podfile`,
   `AppDelegate.swift`, `Info.plist`).
5. Rewrite `hooks/post-test.ts`:
   - Tier 1: structural checks for `Podfile` / SPM manifest / Swift files.
   - Tier 2: replace `./gradlew assembleDebug` with
     `xcodebuild -project ... -scheme ... build` (or `swift build`).
   - Update env precheck: Xcode CLI tools instead of JDK + Android SDK.
6. Add an entry in the root `package.json` scripts:
   `"eval:ios:skill": "adk-eval --domain add-mobile-sdk-ios --protocol skill"`.
7. Author a fresh `CONTRIBUTING.md` for the new domain.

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

## 7. Where to look when something's wrong

- **The LangSmith run** — `LANGCHAIN_PROJECT=mobile-msdk-android-evals`
  on the LangSmith dashboard. The full agent transcript and tool calls
  are there.
- **The captured `assembleDebug` output** — the post-test hook attaches
  the last 50 lines of build output to the `compile:assembleDebug`
  assertion message. Check the failing assertion message in LangSmith.
- **Structural assertion names** — they're greppable and stable. If
  `structural:mobilesync-dep` fails, the skill didn't add the
  dependency line in `app/build.gradle.kts`.
```

- [ ] **Step 2: Commit**

```bash
git add eval/domains/add-mobile-sdk-android/CONTRIBUTING.md
git commit -m "docs: contributor guide for add-mobile-sdk-android domain [W-22453398]"
```

---

## Task 14: End-to-end smoke test (manual)

This task is manual verification, not a TDD-style step. It confirms the whole pipeline is wired up.

**Files:** none modified.

- [ ] **Step 1: Fill in `.env` with real credentials**

```bash
cp .env.template .env
npm run eval:setup
```

Walk through the wizard. For paths:
- `VIBES_SKILLS_DIR` → `$(pwd)/.claude/skills`
- `EVAL_DOMAINS_ROOT` → `$(pwd)/eval/domains`

- [ ] **Step 2: Validate env**

```bash
npm run eval:validate-env
```

Expected: passes. Fix what it complains about before proceeding.

- [ ] **Step 3: Run baseline first**

```bash
npm run eval:baseline
```

Expected: the run completes (may take 10+ minutes including Gradle on cold cache). Probable outcome: structural checks fail and/or `assembleDebug` fails — *this is the floor*. Capture the LangSmith run URL.

- [ ] **Step 4: Run skill protocol**

```bash
npm run eval:skill
```

Expected: structural checks pass and `assembleDebug` succeeds. Capture the LangSmith run URL.

- [ ] **Step 5: Compare runs in LangSmith**

Open the two runs side-by-side and confirm:
- Skill run shows the `add-mobile-sdk-android` skill was invoked.
- Skill run has more passing assertions than baseline.
- The `compile:assembleDebug` delta is positive.

- [ ] **Step 6: Document the result**

Add a brief note to W-22453398 with:
- LangSmith run URLs for both protocols.
- Summary of pass/fail counts for each.
- Any hook adjustments you had to make against the design (open items #1 and onward in the spec).

If the spec's open items #1 (EVAL_DOMAINS_ROOT mechanism) or others got resolved differently than guessed, file follow-up commits to update the spec inline.

---

## Self-Review

**Spec coverage check:**

| Spec section | Implementing task |
|---|---|
| §3 Repo layout | Tasks 1, 4, 5, 6, 8, 13 (creates the trees) |
| §4 Minimal seed app (versions, structure) | Tasks 5, 6 (with build verification in 6.6) |
| §5.1 `eval.config.json` | Task 4 |
| §5.2 `prompt.md` | Task 7 |
| §5.3 `package.json` | Task 1 |
| §5.4 `.env.template` (incl. EVAL_DOMAINS_ROOT) | Task 3 |
| §5.5 `.gitignore` additions | Task 1 |
| §6.1 `pre-test.ts` | Task 9 |
| §6.2 `post-test.ts` Tier 1 + Tier 2 + env precheck | Tasks 10, 11, 12 |
| §7 Contributor doc | Task 13 |
| §8 Open items (verify-during-implementation) | Surfaced in Tasks 2.5 (EVAL_DOMAINS_ROOT), 9.3 + 11.2 + 12.4 (type shapes), 6.6 (version compat) |
| §9 Out of scope | Not implemented (correctly) |

**Placeholder scan:** No "TBD/TODO/implement later" left in step bodies. The CONTRIBUTING.md mentions one TBD ("patterns for per-case overrides") that's intentional — it's documenting a non-decision until a second case exists.

**Type consistency:** Same hook context fields (`ctx.testCaseName`, `ctx.domainDir`, `ctx.prompt`, `ctx.generatedFiles`, `ctx.outputDir`) used throughout. Tasks 9.3, 11.2, and 12.4 include explicit verification-against-real-types steps because adk-eval is consumed as a published package and the type names *might* drift from what `permissionset/hooks/` showed in adk-core source. Adapt-if-needed instructions are inline.

**Critical assumption captured:** Tasks 11 and 12 assume `ctx.generatedFiles` and `ctx.outputDir` exist on `PostTestHookContext` from `@sfdc-internal/adk-eval`. This is grounded in the `permissionset/post-test.ts` reference in adk-core source, where `ctx.generatedFiles` is consumed identically. If the published package's exported `PostTestHookContext` differs, Tasks 11.2 and 12.4 say to adapt the code and update the plan inline.

---

## Execution Handoff

Plan complete and saved to `docs/superpowers/plans/2026-05-12-add-mobile-sdk-android-eval.md`. Two execution options:

**1. Subagent-Driven (recommended)** — fresh subagent per task, review between tasks, fast iteration.

**2. Inline Execution** — execute tasks in this session using executing-plans, batch execution with checkpoints.

Which approach?
