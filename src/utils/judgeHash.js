// SRS-16 FR-13.1, FR-9.5: the hash behind the question-set version and the judgement keys.

/** The base-36 FNV-1a hash of findingKey (src/plugin/beautyRules/shared.js), without its 'k' prefix. */
export function fnv1a36(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
