// SRS-26 FR-1.5: the signature of a drawn part and of a main, and when one is a strong look-alike of the other. Pure.
// One function for both sides: the lint and the reading of mains give the same kind of node.

const MAX_LAYERS = 60;
// from this many layers a weak match needs no equal layer names; Infinity turns that off
export const WEAK_MIN_LAYERS = 4;
const WEAK_SIZE = 0.1;
const PATHS = new Set(['path', 'boolean']);
const painted = (n) => [...n.fills ?? [], ...n.strokes ?? []].some((p) => p.opacity !== 0);
// what a drawing (an icon, a logo, dots) does not have; a frame that paints nothing is none of these
const moreThanDrawing = (n) => n.type === 'text' || n.type === 'image' || n.component === 'copy'
  || n.fills?.some((p) => p.kind === 'image') || (n.type === 'board' && painted(n));
const round = (v) => Math.round((v ?? 0) * 100) / 100;

const paint = (p) => (p.kind === 'solid' ? `${p.color}@${round(p.opacity)}` : p.grad ? JSON.stringify(p.grad) : p.kind);

const lookOf = (n) => [
  n.hidden ? 'hidden' : '',
  (n.fills ?? []).map(paint).join(),
  (n.strokes ?? []).map((s) => `${s.color}@${round(s.opacity)}x${round(s.width)}`).join(),
  n.borderRadius ?? '',
  n.type === 'text' ? `${n.fontSize}/${n.fontWeight}` : '',
  n.pathSig ?? '',
].join('|');

/** null when the part has no child, more than 60 layers, or layers the read did not reach. */
export function partSignature(node) {
  if (!node?.children?.length) return null;
  const look = [];
  const texts = [];
  const names = [];
  const paths = [];
  let drawing = true;
  let unreadable = false; // the drawing of an svg-raw layer is not read
  let layers = 0;
  const walk = (n) => {
    layers += 1;
    if (layers > MAX_LAYERS || n.cut || n.unread) return null;
    look.push(lookOf(n));
    names.push(n.name ?? '');
    if (moreThanDrawing(n)) drawing = false;
    if (PATHS.has(n.type)) paths.push(n.pathSig ?? '');
    if (n.type === 'svg-raw') unreadable = true;
    if (n.type === 'text') texts.push(`${n.characters}#${n.charCount}`);
    const kids = [];
    for (const child of n.children ?? []) {
      const shape = walk(child);
      if (shape === null) return null;
      kids.push(shape);
    }
    return kids.length ? `${n.type}(${kids.join()})` : n.type;
  };
  const shape = walk(node);
  if (shape === null) return null;
  return { shape, look: look.join(';'), width: node.width, height: node.height, layers, texts: texts.join('\n'), names: names.join('\n'), paths: drawing ? (unreadable ? '' : paths.join()) : null };
}

/** Same structure and look; height within 1 px; width within 1 px unless the text differs. */
export const strongMatch = (part, main) => part.shape === main.shape && part.look === main.look
  && Math.abs(part.height - main.height) <= 1
  && (Math.abs(part.width - main.width) <= 1 || part.texts !== main.texts);

/** Same structure and size within 10%, not a strong match, and equal layer names or enough layers to say so without.
 * A drawing needs at least one path and equal paths: circles and rectangles alone say too little. */
export const weakMatch = (part, main) => part.shape === main.shape && !strongMatch(part, main)
  && Math.abs(part.width - main.width) <= WEAK_SIZE * main.width
  && Math.abs(part.height - main.height) <= WEAK_SIZE * main.height
  && (part.names === main.names || part.layers >= WEAK_MIN_LAYERS)
  && (part.paths == null || (!!part.paths && part.paths === main.paths));

export const matchKey = (signature) => `${signature.shape}\n${signature.look}`;

/** @param mains in the order of FR-1.4; keyed by structure and look, the order kept. */
export function mainIndex(mains) {
  const out = new Map();
  for (const main of mains) {
    if (!main.signature) continue;
    const key = matchKey(main.signature);
    if (!out.has(key)) out.set(key, []);
    out.get(key).push(main);
  }
  return out;
}

/** As `mainIndex`, keyed by structure alone. */
export function shapeIndex(mains) {
  const out = new Map();
  for (const main of mains) {
    if (!main.signature) continue;
    const key = main.signature.shape;
    if (!out.has(key)) out.set(key, []);
    out.get(key).push(main);
  }
  return out;
}
