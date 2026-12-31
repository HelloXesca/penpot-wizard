// The tools that create a reusable asset (SRS-23 FR-2.12). On their own, without imports, so that
// code mode can keep them as direct tools.
export const CREATE_ASSET_TOOL_IDS = new Set([
  'create-component',
  'duplicate-component',
  'create-library-colors',
  'create-library-typographies',
  'create-tokens-set',
  'duplicate-tokens-set',
  'create-design-system',
  'promote-to-library',
]);
