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

  // Tier 1 + Tier 2 added in subsequent tasks.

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
