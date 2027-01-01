// SRS-25 K-8: the value of every token in every theme. Penpot resolves only the sets active now, so the references
// are followed here. Pure: it works on the sets and themes of GET_TOKENS_SETS. The order of the sets decides which
// token of a name wins.
import { parseColour } from '../../plugin/colourMath';

export const MAX_TOKENS = 20000;
export const MAX_DEPTH = 50;
const REF = /\{([^{}]*)\}/g;

/**
 * One view per theme (D-5.2-4): its own sets and those of the active themes of the other groups, in the file's set
 * order. Without themes, one view of the sets that are active.
 */
export function themeViews({ sets, themes }) {
  const inOrder = (ids) => sets.filter((s) => ids.has(s.setId)).map((s) => s.setId);
  if (!themes.length) return [{ id: null, name: null, setIds: inOrder(new Set(sets.filter((s) => s.active).map((s) => s.setId))) }];
  return themes.map((theme) => {
    const others = themes.filter((t) => t.active && t.group !== theme.group);
    return { id: theme.id, name: theme.name, group: theme.group, setIds: inOrder(new Set([theme, ...others].flatMap((t) => t.setIds))) };
  });
}

/** '#rgb', '#rgba', '#rrggbb', '#rrggbbaa', rgb(), rgba(), hsl() and hsla() -> { r, g, b, a }, anything else null. */
export function colourOf(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim().toLowerCase();
  if (text.startsWith('#')) {
    let hex = text.slice(1);
    if (!/^[0-9a-f]+$/.test(hex) || ![3, 4, 6, 8].includes(hex.length)) return null;
    if (hex.length < 6) hex = [...hex].map((c) => c + c).join('');
    const rgb = parseColour(hex.slice(0, 6));
    return { ...rgb, a: hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1 };
  }
  const call = /^(rgba?|hsla?)\(([^()]*)\)$/.exec(text);
  if (!call) return null;
  const parts = call[2].split(/[\s,/]+/).filter(Boolean);
  if (parts.length < 3 || parts.length > 4 || !parts.every((p) => /^-?(\d+\.?\d*|\.\d+)(%|deg)?$/.test(p))) return null;
  const clamp = (v, hi) => Math.max(0, Math.min(hi, v));
  const share = (p) => clamp(parseFloat(p) / (p.endsWith('%') ? 100 : 1), 1);
  const a = parts.length === 4 ? share(parts[3]) : 1;
  if (!call[1].startsWith('hsl')) {
    const [r, g, b] = parts.slice(0, 3).map((p) => clamp(p.endsWith('%') ? parseFloat(p) * 2.55 : parseFloat(p), 255));
    return { r, g, b, a };
  }
  const h = ((parseFloat(parts[0]) % 360) + 360) % 360;
  const s = clamp(parseFloat(parts[1]) / 100, 1);
  const l = clamp(parseFloat(parts[2]) / 100, 1);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return { r: f(0), g: f(8), b: f(4), a };
}

/** Every string of a value: a composite token (typography, shadow) has its references inside. */
export function stringsOf(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => stringsOf(v, out));
  return out;
}

export const refsOf = (raw) => [...new Set(stringsOf(raw).flatMap((s) => [...s.matchAll(REF)].map((m) => m[1].trim())))];

/** A text, a number or a switch, at any depth: a composite value may hold only numbers. */
const hasValue = (v) => {
  if (typeof v === 'string') return !!v.trim();
  if (v && typeof v === 'object') return Object.values(v).some(hasValue);
  return typeof v === 'number' || typeof v === 'boolean';
};

/** The strongly connected groups of the reference graph, those without unresolved references first (Tarjan, no recursion). */
function groupsOf(names, edges) {
  const index = new Map();
  const low = new Map();
  const stack = [];
  const onStack = new Set();
  const groups = [];
  for (const root of names) {
    if (index.has(root)) continue;
    const work = [[root, 0]];
    while (work.length) {
      const step = work[work.length - 1];
      const [name, next] = step;
      if (next === 0 && !index.has(name)) {
        index.set(name, index.size);
        low.set(name, index.get(name));
        stack.push(name);
        onStack.add(name);
      }
      const to = edges.get(name);
      if (next < to.length) {
        step[1] += 1;
        const other = to[next];
        if (!index.has(other)) work.push([other, 0]);
        else if (onStack.has(other)) low.set(name, Math.min(low.get(name), index.get(other)));
        continue;
      }
      work.pop();
      const parent = work[work.length - 1]?.[0];
      if (parent !== undefined) low.set(parent, Math.min(low.get(parent), low.get(name)));
      if (low.get(name) !== index.get(name)) continue;
      const group = [];
      let member;
      do {
        member = stack.pop();
        onStack.delete(member);
        group.push(member);
      } while (member !== name);
      groups.push(group);
    }
  }
  return groups;
}

/** The value of one token whose references are all resolved. */
function valueOf(raw, tokens) {
  if (typeof raw !== 'string') return raw;
  const whole = /^\s*\{([^{}]*)\}\s*$/.exec(raw);
  if (whole) return tokens.get(whole[1].trim()).value;
  return raw.replace(REF, (_, name) => String(tokens.get(name.trim()).value));
}

function resolveView(tokens, elsewhere) {
  const names = [...tokens.keys()];
  const refs = new Map(names.map((n) => [n, refsOf(tokens.get(n).raw)]));
  const edges = new Map(names.map((n) => [n, refs.get(n).filter((r) => tokens.has(r))]));
  const depth = new Map();
  for (const group of groupsOf(names, edges)) {
    if (group.length > 1 || edges.get(group[0]).includes(group[0])) {
      const circle = [...group].sort();
      for (const name of group) Object.assign(tokens.get(name), { error: 'circle', ref: circle[0], circle });
      continue;
    }
    const [name] = group;
    const token = tokens.get(name);
    const missing = refs.get(name).find((r) => !tokens.has(r));
    const broken = edges.get(name).map((r) => [r, tokens.get(r)]).find(([, t]) => t.error);
    depth.set(name, 1 + Math.max(0, ...edges.get(name).map((r) => depth.get(r) ?? 0)));
    if (!hasValue(token.raw)) token.error = 'empty';
    else if (missing !== undefined) {
      if (elsewhere.has(missing)) token.error = 'formula';
      else Object.assign(token, { error: 'missing', ref: missing });
    }
    else if (broken) {
      const [ref, other] = broken;
      // a value that cannot be worked out is no fault of the token that uses it
      if (other.error === 'formula') token.error = 'formula';
      // the cause, not the next token of the chain (D-5.2-5)
      else Object.assign(token, { error: 'depends', ref: other.error === 'depends' || other.error === 'circle' ? other.ref : ref });
    } else if (depth.get(name) > MAX_DEPTH) token.error = 'formula';
    else {
      token.value = valueOf(token.raw, tokens);
      if (token.type === 'color' && !colourOf(token.value)) {
        delete token.value;
        token.error = 'formula';
      }
    }
  }
  return tokens;
}

/** The token names of the theme groups that have no active theme: which of them would apply is not known. */
function namesOfIdleGroups({ sets, themes }, view) {
  const active = new Set(themes.filter((t) => t.active).map((t) => t.group));
  const ids = new Set(themes.filter((t) => t.group !== view.group && !active.has(t.group)).flatMap((t) => t.setIds));
  return new Set(sets.filter((s) => ids.has(s.setId)).flatMap((s) => s.tokens.map((t) => t.name)));
}

/** The sets that at least one view reads. */
export const viewedSets = (tokens) => new Set(themeViews(tokens).flatMap((v) => v.setIds));

/**
 * @returns {{ views: { id, name, group, tokens: Map<string, object> }[], notWorkedOut: number }} a token of a view is
 * { tokenId, setId, setName, type, raw, value } or has `error`: 'missing' | 'circle' | 'empty' | 'depends' | 'formula',
 * with `ref` (the missing name or the cause) and `circle` (its sorted names)
 */
export function resolveThemes({ sets, themes }) {
  const byId = new Map(sets.map((s) => [s.setId, s]));
  const left = new Set();
  const views = themeViews({ sets, themes }).map(({ setIds, ...view }) => {
    const winners = new Map();
    for (const setId of setIds) {
      const set = byId.get(setId);
      for (const t of set.tokens) winners.set(t.name, { tokenId: t.id, setId, setName: set.name, type: t.type, raw: t.value });
    }
    const names = [...winners.keys()].sort();
    const tokens = new Map(names.slice(0, MAX_TOKENS).map((n) => [n, winners.get(n)]));
    names.slice(MAX_TOKENS).forEach((n) => left.add(n));
    for (const [name, token] of resolveView(tokens, namesOfIdleGroups({ sets, themes }, view))) if (token.error === 'formula') left.add(name);
    return { ...view, tokens };
  });
  return { views, notWorkedOut: left.size };
}
