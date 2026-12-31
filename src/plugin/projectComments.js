/**
 * SRS-23 step 4, package C (plan 3.2 C1): payload.part threads,comments of READ_PROJECT_ASSETS. Not built yet.
 * Every reply carries readHead() of projectAssets.js: `file` and `writing`. Plugin realm (SES): no
 * global timers (lintPause.js has pause()).
 */
export function handleCommentsRead(_payload, _pp = globalThis.penpot) {
  return { success: false, message: 'not built' };
}
