// R-4 Could be a component (SRS-26 FR-1.2, FR-1.7). The same check as the Diagnosis flag (SRS-21 FR-6.5), on the layers
// the lint read.
import { sizeKey } from './componentParts';
import { componentCandidatesFlagged, COMPONENT_MIN_SET, COMPONENT_SIZE_TOLERANCE_PX, kindOf } from '../../utils/surfaceTree';

const close = (a, b) => Math.abs(a.width - b.width) <= COMPONENT_SIZE_TOLERANCE_PX
  && Math.abs(a.height - b.height) <= COMPONENT_SIZE_TOLERANCE_PX;

/** Groups and boards of one screen that hold layers and are neither an instance nor inside a component. */
function candidates(screen) {
  const out = [];
  const walk = (info) => {
    if (info.node.component) return;
    for (const child of info.children) {
      const n = child.node;
      if (!n.component && (n.type === 'group' || n.type === 'board') && (n.children?.length ?? 0) > 0) {
        out.push({
          info: child, id: n.id, type: n.type, width: n.width, height: n.height,
          sig: n.children.map((c) => kindOf(c, false)).sort().join(','),
        });
      }
      walk(child);
    }
  };
  walk(screen);
  return out;
}

/** The flagged candidates in sets of one type, kind of children and size. */
export function alikeSets(cands) {
  const flagged = componentCandidatesFlagged(cands);
  let rest = cands.filter((c) => flagged.has(c.id));
  const sets = [];
  while (rest.length) {
    const [first] = rest;
    const set = rest.filter((c) => c.type === first.type && c.sig === first.sig && close(c, first));
    sets.push(set);
    rest = rest.filter((c) => !set.includes(c));
  }
  return sets.filter((s) => s.length >= COMPONENT_MIN_SET);
}

function run(ctx) {
  const root = ctx.index.order[0];
  if (!root) return;
  const copies = new Set(ctx.reported('R-3').map((d) => d.shapes[0].node.id));
  const differing = new Set(ctx.reported('B-11').flatMap((d) => d.ownerIds ?? []));
  for (const screen of root.children.filter((c) => c.node.type === 'board')) {
    for (const set of alikeSets(candidates(screen))) {
      if (set.some((c) => copies.has(c.id) || differing.has(c.id))) continue;
      const members = set.map((c) => c.info).filter((i) => i.inScope);
      if (members.length < COMPONENT_MIN_SET) continue;
      const [first] = set;
      ctx.report({
        rule: 'R-4', variant: `alike:${first.sig}`, level: 'hint', shapes: members, unitLevel: false,
        measured: { kind: 'parts', parts: members.length },
        limit: COMPONENT_MIN_SET,
        excess: 0,
        fix: { action: 'none', text: 'Ask the agent to make one component of them' },
        keyNumbers: { lengths: sizeKey(first) },
        message: `These ${members.length} parts are alike and could be one component`,
      });
    }
  }
}

export const r4 = {
  id: 'R-4',
  name: 'Could be a component',
  levels: ['hint'],
  need: ['component', 'componentIds'],
  reuse: true,
  run,
};
