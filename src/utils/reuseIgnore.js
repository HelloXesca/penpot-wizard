// SRS-26 FR-4.5: "Ignore on this page" is one entry for a rule, level, asset and page; it hides later findings too. Pure.

const PREFIX = 'g|';
const assetRef = (a) => `${a.type}:${a.libraryId}:${a.id}`;

export const assetLabel = (a) => (a.type === 'token' ? `token ${a.name}` : `${a.name} (${a.libraryName})`);

export const groupIgnoreKey = ({ rule, level, asset, pageId }) => `${PREFIX}${rule}|${level}|${assetRef(asset)}|${pageId}`;

export function parseGroupIgnoreKey(key) {
  if (!key.startsWith(PREFIX)) return null;
  const [, rule, level, ref, pageId] = key.split('|');
  return { rule, level, ref, pageId };
}

/** The ignore map with one more entry for each finding that a group entry of this page hides. */
export function effectiveIgnored(ignored, findings, pageId) {
  let out = ignored;
  for (const f of findings) {
    if (!f.asset || ignored[f.key]) continue;
    const group = groupIgnoreKey({ rule: f.rule, level: f.level, asset: f.asset, pageId });
    if (!ignored[group]) continue;
    if (out === ignored) out = { ...ignored };
    out[f.key] = { ...ignored[group], group };
  }
  return out;
}

/** The "Ignored on this page" rows of a page, also the ones that hide nothing now. */
export function ignoredGroupsOnPage(ignored, findings, pageId) {
  const effective = effectiveIgnored(ignored, findings, pageId);
  return Object.entries(ignored).filter(([key]) => parseGroupIgnoreKey(key)?.pageId === pageId).map(([key, entry]) => {
    const hidden = findings.filter((f) => effective[f.key]?.group === key);
    return { key, label: entry.label ?? '', reason: entry.reason, count: hidden.length, findings: hidden };
  });
}
