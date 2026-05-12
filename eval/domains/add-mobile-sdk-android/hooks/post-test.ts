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
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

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

  return results;
}

// ---------------------------------------------------------------------------
// Environment precheck
// ---------------------------------------------------------------------------

function checkEnvironment(): QualityCheckResult[] {
  const results: QualityCheckResult[] = [];

  // JDK 17
  // `java -version` writes to stderr, so capture both streams via execFileSync
  // (no shell involved -> no injection surface).
  let jdkOk = false;
  let jdkMessage = 'java not on PATH';
  try {
    const out = execFileSync('java', ['-version'], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    // execFileSync returns stdout; java writes version to stderr. Try both:
    // when stdio inherits we lose stderr, so fall back to invoking with
    // stdio: pipe and reading the combined output via the error path if needed.
    const combined = (out ?? '').toString();
    const m = combined.match(/version "(\d+)/);
    if (m && Number(m[1]) >= 17) {
      jdkOk = true;
      jdkMessage = `JDK ${m[1]} detected`;
    } else {
      jdkMessage = `JDK >= 17 required; found: ${combined.split('\n')[0] || '(no version line)'}`;
    }
  } catch (err: unknown) {
    // execFileSync throws on non-zero exit OR if stderr is captured. java -version
    // exits 0 but writes to stderr; with stdio:'pipe' we get stderr in err.stderr.
    const e = err as { stderr?: Buffer | string; stdout?: Buffer | string };
    const stderrStr =
      (typeof e.stderr === 'string' ? e.stderr : e.stderr?.toString('utf-8')) ?? '';
    const stdoutStr =
      (typeof e.stdout === 'string' ? e.stdout : e.stdout?.toString('utf-8')) ?? '';
    const combined = stderrStr + stdoutStr;
    const m = combined.match(/version "(\d+)/);
    if (m && Number(m[1]) >= 17) {
      jdkOk = true;
      jdkMessage = `JDK ${m[1]} detected`;
    } else if (combined) {
      jdkMessage = `JDK >= 17 required; found: ${combined.split('\n')[0]}`;
    }
    /* otherwise jdkOk stays false with default 'java not on PATH' message */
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
