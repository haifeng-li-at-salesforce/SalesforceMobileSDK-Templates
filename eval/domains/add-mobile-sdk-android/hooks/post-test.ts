/**
 * postTest hook for the add-mobile-sdk-android domain.
 *
 * Authoritative pass/fail. Two tiers:
 *   1. Structural assertions on generated files.
 *   2. ./gradlew assembleDebug in the agent's output dir.
 * Plus an env precheck that fails fast with a clear message
 * when the host isn't configured for Android builds.
 */

import type { PostTestHookContext, QualityCheckResult } from '@sfdc-internal/adk-eval';
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export default async function validateAddMobileSdkAndroid(
  ctx: PostTestHookContext,
): Promise<QualityCheckResult[]> {
  const results: QualityCheckResult[] = [];

  // ---- Env precheck -------------------------------------------------------
  results.push(...checkEnvironment());
  if (results.some((r) => !r.passed)) {
    // Don't bother running structural checks or gradle if env is broken.
    return results;
  }

  // ---- Tier 1: Structural assertions --------------------------------------
  results.push(...checkStructuralAssertions(ctx));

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

  return results;
}

// ---------------------------------------------------------------------------
// Environment precheck
// ---------------------------------------------------------------------------

function checkEnvironment(): QualityCheckResult[] {
  const results: QualityCheckResult[] = [];

  // JDK 17 — `java -version` exits 0 but writes the version banner to stderr,
  // so we use spawnSync to capture both streams without invoking a shell.
  let jdkOk = false;
  let jdkMessage = 'java not on PATH';
  const probe = spawnSync('java', ['-version'], { encoding: 'utf-8' });
  if (probe.error) {
    /* jdkOk stays false with default 'java not on PATH' message */
  } else {
    const combined = (probe.stdout ?? '') + (probe.stderr ?? '');
    const m = combined.match(/version "(\d+)/);
    if (m && Number(m[1]) >= 17) {
      jdkOk = true;
      jdkMessage = `JDK ${m[1]} detected`;
    } else if (combined) {
      jdkMessage = `JDK >= 17 required; found: ${combined.split('\n')[0]}`;
    }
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

// ---------------------------------------------------------------------------
// Tier 1: Structural assertions on generated files
// ---------------------------------------------------------------------------

function checkStructuralAssertions(ctx: PostTestHookContext): QualityCheckResult[] {
  const results: QualityCheckResult[] = [];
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

// ---------------------------------------------------------------------------
// Tier 2: ./gradlew assembleDebug
// ---------------------------------------------------------------------------
//
// PostTestHookContext does NOT expose the agent's writable filesystem workdir
// (it only provides in-memory `generatedFiles` plus a read-only
// `testCase.seedDataDir`). To run a real Gradle build we materialize the
// agent's output on top of seed-data into a fresh temp directory and run
// gradlew there.

const GRADLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes

async function runGradleAssembleDebug(
  ctx: PostTestHookContext,
): Promise<QualityCheckResult> {
  // Materialize: seed-data (if any) -> generatedFiles overlay -> temp workdir.
  let workdir: string;
  try {
    workdir = materializeWorkspace(ctx);
  } catch (err) {
    return {
      name: 'compile:assembleDebug',
      passed: false,
      message: `Failed to materialize workspace for build: ${(err as Error).message}`,
      severity: 'error',
    };
  }

  try {
    const gradlew = join(workdir, 'gradlew');
    if (!existsSync(gradlew)) {
      return {
        name: 'compile:assembleDebug',
        passed: false,
        message: `gradlew not found at ${gradlew} — agent likely deleted or moved seed files`,
        severity: 'error',
      };
    }

    return await new Promise((resolve) => {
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
  } finally {
    try {
      rmSync(workdir, { recursive: true, force: true });
    } catch {
      /* best-effort cleanup; tmp dir will be reaped by the OS eventually */
    }
  }
}

/**
 * Build a fresh temp workspace by copying seed-data (if present) and then
 * overlaying the agent's generatedFiles. Returns the temp dir path.
 */
function materializeWorkspace(ctx: PostTestHookContext): string {
  const workdir = mkdtempSync(join(tmpdir(), 'add-mobile-sdk-android-build-'));

  // 1. Copy seed-data if available so gradle has a complete project skeleton.
  const seedDir = ctx.testCase.seedDataDir;
  if (seedDir && existsSync(seedDir)) {
    cpSync(seedDir, workdir, { recursive: true });
  }

  // 2. Overlay agent-generated files (agent output wins on collision).
  for (const file of ctx.generatedFiles) {
    const dest = join(workdir, file.path);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, file.content);
  }

  // 3. Ensure gradlew is executable (cpSync preserves perms but generated
  //    files written above lose the +x bit — only relevant if the agent
  //    overwrote gradlew, which is unusual but possible).
  const gradlew = join(workdir, 'gradlew');
  if (existsSync(gradlew)) {
    try {
      chmodSync(gradlew, 0o755);
    } catch (err) {
      // Tolerate the race where the file disappears between existsSync and
      // chmodSync; surface anything else (EPERM, EROFS, etc.) so we don't
      // silently produce a workspace that can't run gradlew.
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }
  }

  return workdir;
}

function tail(s: string, lines: number): string {
  const arr = s.split('\n');
  return arr.slice(Math.max(0, arr.length - lines)).join('\n');
}
