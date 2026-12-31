/**
 * SRS-23 step 4, package B (plan 3.2 B1): payload.part pages,screens of READ_PROJECT_ASSETS. Not built yet.
 * Every reply carries readHead() of projectAssets.js: `file` and `writing`. Plugin realm (SES): no
 * global timers (lintPause.js has pause()).
 */
export function handleScreensRead(_payload, _pp = globalThis.penpot) {
  return { success: false, message: 'not built' };
}
