/**
 * postTest hook for the add-mobile-sdk-android domain.
 *
 * Authoritative pass/fail. Two tiers:
 *   1. Structural assertions on agent output (generatedFiles + on-disk fallback).
 *   2. ./gradlew assembleDebug in the agent's workspace dir.
 * Plus an env precheck that fails fast with a clear message
 * when the host isn't configured for Android builds.
 */

import type { PostTestHookContext, QualityCheckResult } from '@sfdc-internal/adk-eval';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export default async function validateAddMobileSdkAndroid(
  ctx: PostTestHookContext,
): Promise<QualityCheckResult[]> {
  const results: QualityCheckResult[] = [];

  // ---- Env precheck -------------------------------------------------------
  results.push(...checkEnvironment());
  if (results.some((r) => !r.passed)) {
    return results;
  }

  // ---- Tier 1: Structural assertions --------------------------------------
  results.push(...checkStructuralAssertions(ctx));

  // ---- Tier 2: Real Gradle build ------------------------------------------
  // Skip Tier 2 if no structural check passed (no usable output to build).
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
// Tier 1: Structural assertions on agent output
// ---------------------------------------------------------------------------
//
// The runner reports files the agent claims to have written (`generatedFiles`),
// but the agent often *modifies* existing seed-data files in place rather than
// rewriting them — those edits aren't surfaced as `generatedFiles`. So for each
// expected artifact we look first in `generatedFiles`, then fall back to
// reading the on-disk state at `ctx.outputDir`.

interface FoundFile {
  path: string;
  content: string;
  source: 'generated' | 'workspace';
}

function findFileWithFallback(
  ctx: PostTestHookContext,
  matches: (path: string) => boolean,
  workspaceRelativePath: string,
): FoundFile | undefined {
  const reported = ctx.generatedFiles.find((f) => matches(f.path));
  if (reported) {
    return { path: reported.path, content: reported.content, source: 'generated' };
  }
  if (ctx.outputDir) {
    const abs = join(ctx.outputDir, workspaceRelativePath);
    if (existsSync(abs)) {
      try {
        return { path: workspaceRelativePath, content: readFileSync(abs, 'utf-8'), source: 'workspace' };
      } catch {
        /* unreadable for some reason; treat as missing */
      }
    }
  }
  return undefined;
}

function checkStructuralAssertions(ctx: PostTestHookContext): QualityCheckResult[] {
  const results: QualityCheckResult[] = [];

  const assertion = (
    name: string,
    rel: string,
    matches: (path: string) => boolean,
    contentCheck: (content: string) => boolean,
    successMessage: string,
  ): QualityCheckResult => {
    const found = findFileWithFallback(ctx, matches, rel);
    const passed = !!found && contentCheck(found.content);
    return {
      name,
      passed,
      message: !found
        ? `${rel} not found in agent output or workspace`
        : `${found.path}: ${successMessage} (source=${found.source})`,
      severity: 'error',
    };
  };

  // build.gradle.kts contains MobileSync dependency
  results.push(
    assertion(
      'structural:mobilesync-dep',
      'app/build.gradle.kts',
      (p) => p.endsWith('app/build.gradle.kts'),
      (c) => /com\.salesforce\.mobilesdk:MobileSync:13\./.test(c),
      'MobileSync 13.x dependency check',
    ),
  );

  // AndroidManifest.xml has android:name=".MainApplication"
  results.push(
    assertion(
      'structural:manifest-application-name',
      'app/src/main/AndroidManifest.xml',
      (p) => p.endsWith('app/src/main/AndroidManifest.xml'),
      (c) => /android:name="\.MainApplication"/.test(c),
      'android:name=".MainApplication" check',
    ),
  );

  // MainApplication.kt exists and calls initNative
  results.push(
    assertion(
      'structural:main-application-init-native',
      'app/src/main/kotlin/com/example/minapp/MainApplication.kt',
      (p) => /MainApplication\.kt$/.test(p),
      (c) => /MobileSyncSDKManager\.initNative\s*\(/.test(c),
      'MobileSyncSDKManager.initNative() check',
    ),
  );

  // MainActivity.kt extends SalesforceActivity
  results.push(
    assertion(
      'structural:main-activity-superclass',
      'app/src/main/kotlin/com/example/minapp/MainActivity.kt',
      (p) => /MainActivity\.kt$/.test(p),
      (c) => /:\s*SalesforceActivity\s*\(\s*\)/.test(c),
      'extends SalesforceActivity check',
    ),
  );

  // bootconfig.xml exists with required entries
  results.push(
    assertion(
      'structural:bootconfig',
      'app/src/main/res/values/bootconfig.xml',
      (p) => p.endsWith('res/values/bootconfig.xml'),
      (c) =>
        /<string\s+name="remoteAccessConsumerKey">/.test(c) &&
        /<string\s+name="oauthRedirectURI">/.test(c),
      'remoteAccessConsumerKey + oauthRedirectURI check',
    ),
  );

  // servers.xml exists with a <server element
  results.push(
    assertion(
      'structural:servers',
      'app/src/main/res/xml/servers.xml',
      (p) => p.endsWith('res/xml/servers.xml'),
      (c) => /<server\b/.test(c),
      '<server> element check',
    ),
  );

  return results;
}

// ---------------------------------------------------------------------------
// Tier 2: ./gradlew assembleDebug
// ---------------------------------------------------------------------------

const GRADLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes

async function runGradleAssembleDebug(
  ctx: PostTestHookContext,
): Promise<QualityCheckResult> {
  if (!ctx.outputDir) {
    return {
      name: 'compile:assembleDebug',
      passed: false,
      message:
        'ctx.outputDir is undefined — runner did not expose a writable workspace ' +
        '(non-vibes surface?); cannot run gradle build',
      severity: 'error',
    };
  }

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
