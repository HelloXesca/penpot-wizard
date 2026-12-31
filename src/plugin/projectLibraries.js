/**
 * SRS-23 step 4, package A (plan 3.2 A1): payload.part check of READ_PROJECT_ASSETS. Not built yet.
 * Every reply carries readHead() of projectAssets.js: `file` and `writing`. Plugin realm (SES): no
 * global timers (lintPause.js has pause()).
 */
export function handleLibraryCheck(_payload, _pp = globalThis.penpot) {
  return { success: false, message: 'not built' };
}
