// E2E-only (SRS-34 part 6.3): a LINT_DESIGN payload without the names and texts of the design, to be kept as a test tree.
// Ids become n1, n2 in walk order. Names keep only the words the rules look for (containers.js, q9Targets.js), texts keep
// their length, spaces and case. All other fields are untouched.
const RULE_WORDS = /button|btn|chip|tag|badge|pill|tab(?!le)|link|toggle/gi;

const mask = (s) => String(s).replace(/\p{Lu}/gu, 'X').replace(/\p{L}/gu, (c) => (c === 'X' ? c : 'x')).replace(/\p{N}/gu, '0');

export function anonPayload(payload) {
  const ids = new Map();
  const colourIds = new Map();
  const counts = {};
  const number = (map, id, letter) => map.get(id) ?? map.set(id, `${letter}${map.size + 1}`).get(id);
  const walk = (node) => {
    const id = number(ids, node.id, 'n');
    counts[node.type] = (counts[node.type] ?? 0) + 1;
    const words = String(node.name ?? '').match(RULE_WORDS) ?? [];
    const out = { ...node, id, name: node.isPage ? '' : [`${node.type}${counts[node.type]}`, ...words].join(' ') };
    if (node.characters !== undefined) out.characters = mask(node.characters);
    if (node.fills) out.fills = node.fills.map((f) => (f.refId ? { ...f, refId: number(colourIds, f.refId, 'r') } : f));
    if (node.strokes) out.strokes = node.strokes.map((s) => (s.refId ? { ...s, refId: number(colourIds, s.refId, 'r') } : s));
    if (node.componentId) out.componentId = number(colourIds, node.componentId, 'r');
    if (node.children) out.children = node.children.map(walk);
    return out;
  };
  const tree = walk(payload.tree);
  const { scope, libraryColours } = payload;
  return {
    tree,
    pageBackground: payload.pageBackground ?? null,
    libraryColours: libraryColours?.map((c, i) => ({
      id: number(colourIds, c.id, 'r'), name: `c${i + 1}`, color: c.color, opacity: c.opacity,
    })) ?? null,
    ...(scope ? { scope: { kind: scope.kind, pageId: 'p1', shapeIds: (scope.shapeIds ?? []).map((s) => ids.get(s)).filter(Boolean) } } : {}),
    ...(payload.layout !== undefined ? { layout: payload.layout } : {}),
    truncated: payload.truncated === true,
  };
}
