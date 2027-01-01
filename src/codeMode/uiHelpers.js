// The `ui` drawing helpers of scripts (SRS-34 FR-5). UI side only, so plugin.js does not grow: the
// text of makeUi travels with the script and runs in either engine, built on the script's own `api`.
//
// PUBLIC API
//   UI_HELPER_AGENT_IDS  the agents that get `ui`; emptying it switches the unit off
//   UI_TOOL_IDS          the tools the helpers call, added to the scope of such a run
//   getsUi(agent)
//   UI_SETS, getUiSet(), setUiSet(set)   which set is measured (plan 6.8), each one change on the last:
//     U0 the four helpers; U1 only text and icon; U2 also the nearest weight the font has;
//     U3 also no wait for a text without width
//   makeUi(api, icons, sleep, set?)  -> frozen { box, text, icon, frame }, from U1 { text, icon }
//   addUi(source, code)  -> { source, headLength }   the prepared script with `ui` in front of it
//   uiTexts()  -> { prompt, docs, index } of the set
//   UI_PROMPT, UI_DOCS, UI_INDEX (of U0)

import { UI_ICONS } from '@/assets/uiIcons.js';

export const UI_HELPER_AGENT_IDS = [];
export const UI_TOOL_IDS = ['create-rectangle', 'create-text', 'create-board', 'import-svg', 'get-shape'];
export const getsUi = (agent) => !agent?.isUserCreated && UI_HELPER_AGENT_IDS.includes(agent?.id);

export const UI_SETS = Object.freeze(['U0', 'U1', 'U2', 'U3']);
let uiSet = 'U0';
export const getUiSet = () => uiSet;
export const setUiSet = (set) => { uiSet = UI_SETS.includes(set) ? set : 'U0'; };

// makeUi runs from its own text (toString): it must not use any name from outside itself.
export function makeUi(api, icons, sleep, set) {
  const step = Number(String(set || 'U0').slice(1));
  const PAINT = ['x', 'y', 'width', 'height', 'fill', 'radius', 'stroke', 'shadow', 'name', 'tokens'];
  const OPTIONS = {
    box: PAINT,
    frame: PAINT.concat(['layout', 'gap', 'padding']),
    text: ['x', 'y', 'width', 'size', 'weight', 'color', 'align', 'name', 'tokens'],
    icon: ['x', 'y', 'size', 'color'],
  };
  const FIELDS = {
    parentId: 'parent', parentX: 'x', parentY: 'y', borderRadius: 'radius', strokes: 'stroke',
    shadows: 'shadow', fills: 'fill', fontSize: 'size', fontWeight: 'weight', characters: 'text',
  };
  const fail = (helper, option, message) => {
    throw new Error('ui.' + helper + ': option "' + option + '": ' + message);
  };
  const clean = (args) => {
    for (const key of Object.keys(args)) if (args[key] === undefined) delete args[key];
    return args;
  };
  const check = (helper, options, keys, label) => {
    if (options === null || typeof options !== 'object') throw new Error('ui.' + helper + ': ' + label + ' must be an object with ' + keys.join(', '));
    for (const key of Object.keys(options)) {
      if (!keys.includes(key)) throw new Error('ui.' + helper + ': unknown option "' + key + '". ' + label + ' are ' + keys.join(', '));
    }
    return options;
  };
  const parentOf = (helper, parent) => {
    const id = typeof parent === 'string' ? parent : parent && parent.id;
    if (!id) throw new Error('ui.' + helper + ': give a parent (an id, or what a ui helper returned)');
    return id;
  };
  const optionOf = (helper, path) => {
    const [first, second] = String(path).split('.');
    if (first === 'flex') {
      if (/Gap$/.test(second)) return 'gap';
      return /Padding$/.test(second) ? 'padding' : 'layout';
    }
    if (helper === 'text' && first === 'fills') return 'color';
    if (helper === 'icon' && first === 'width') return 'size';
    return FIELDS[first] || first;
  };
  // checked here: Penpot's own refusal of a colour names neither the helper nor the option
  const colour = (helper, option, value) => {
    // null too: api.* would leave an empty field out (SRS-34 FR-6.1)
    if (value === null || (typeof value === 'string' && !/^#([0-9a-fA-F]{3}){1,2}$/.test(value))) fail(helper, option, 'the colour must be "#rrggbb"');
  };
  const paint = (helper, o) => {
    const stroke = o.stroke === undefined ? undefined : check(helper, o.stroke, ['color', 'width'], 'stroke options');
    const shadow = o.shadow === undefined ? undefined : check(helper, o.shadow, ['x', 'y', 'blur', 'color', 'opacity'], 'shadow options');
    const or = (value, other) => (value === undefined ? other : value);
    colour(helper, 'fill', o.fill);
    colour(helper, 'stroke', stroke && stroke.color);
    colour(helper, 'shadow', shadow && shadow.color);
    return {
      width: o.width,
      height: o.height,
      fills: o.fill === undefined ? undefined : [{ fillColor: o.fill }],
      borderRadius: o.radius,
      strokes: stroke && [clean({ strokeColor: stroke.color, strokeWidth: or(stroke.width, 1), strokeAlignment: 'inner', strokeStyle: 'solid' })],
      shadows: shadow && [{
        style: 'drop-shadow', 'offset-x': or(shadow.x, 0), 'offset-y': or(shadow.y, 4), blur: or(shadow.blur, 12), spread: 0,
        color: { color: or(shadow.color, '#000000'), opacity: or(shadow.opacity, 0.12) },
      }],
      name: o.name,
      tokens: o.tokens,
    };
  };
  const made = (shape, o) => ({
    id: shape.id,
    x: o.x === undefined ? 0 : o.x,
    y: o.y === undefined ? 0 : o.y,
    width: shape.width === undefined ? o.width : shape.width,
    height: shape.height === undefined ? o.height : shape.height,
  });
  const at = (o) => ({ x: o.x === undefined ? 0 : o.x, y: o.y === undefined ? 0 : o.y });
  const nearest = (name) => {
    const distance = (a, b) => {
      let row = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i += 1) {
        const next = [i];
        for (let j = 1; j <= b.length; j += 1) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        row = next;
      }
      return row[b.length];
    };
    const wanted = String(name).slice(0, 40);
    return Object.keys(icons).map((key) => [distance(wanted, key), key]).sort((a, b) => a[0] - b[0]).slice(0, 3).map((pair) => pair[1]);
  };

  // An error of a helper points at the line of the script that called it, not at the helper.
  const helper = (name, body) => async (...args) => {
    const site = String(new Error().stack);
    try {
      return await body(...args);
    } catch (err) {
      if (!(err instanceof Error)) throw err;
      let out = err;
      if (err.issues && err.issues.length) {
        out = new Error('ui.' + name + ': ' + err.issues.map((i) => 'option "' + optionOf(name, i.path) + '": ' + i.message).join('; '));
      }
      const frames = site.split('\n').filter((line) => /:\d+:\d+/.test(line)).slice(1);
      try {
        out.stack = [out.name + ': ' + out.message].concat(frames).join('\n');
      } catch {
        // the engine's position is kept
      }
      throw out;
    }
  };

  const box = helper('box', async (parent, options = {}) => {
    const o = check('box', options, OPTIONS.box, 'box options');
    const parentId = parentOf('box', parent);
    const p = at(o);
    const r = await api.createRectangle(clean({ parentId, parentX: p.x, parentY: p.y, ...paint('box', o) }));
    return made(r.shape, o);
  });

  let measured = true;
  const text = helper('text', async (parent, words, options = {}) => {
    const o = check('text', options, OPTIONS.text, 'text options');
    const parentId = parentOf('text', parent);
    if (typeof words !== 'string' && typeof words !== 'number') throw new Error('ui.text: the second argument is the text, a string');
    const p = at(o);
    colour('text', 'color', o.color);
    const args = clean({
      parentId, parentX: p.x, parentY: p.y, characters: String(words), width: o.width,
      growType: o.width === undefined ? 'auto-width' : 'auto-height',
      fontSize: o.size, fontWeight: o.weight, align: o.align, name: o.name, tokens: o.tokens,
      fills: o.color === undefined ? undefined : [{ fillColor: o.color }],
    });
    let r;
    try {
      r = await api.createText(args);
    } catch (err) {
      // U2: the refusal names the weights the font has; the text that was refused is already removed
      const refused = step >= 2 && o.weight !== undefined && /has no \d+ normal variant\. Available: ([^]*)/.exec(String(err && err.message));
      const have = refused ? (refused[1].match(/\d+(?= normal)/g) || []).map(Number) : [];
      if (!have.length) throw err;
      args.fontWeight = have.sort((a, b) => Math.abs(a - o.weight) - Math.abs(b - o.weight) || b - a)[0];
      r = await api.createText(args);
    }
    // U3: one line has the height of its size and line height (1.2, Penpot's own); its width is not known yet
    if (step >= 3 && o.width === undefined) {
      const lines = String(words).split('\n').length;
      return { ...made(r.shape, o), width: undefined, height: Math.ceil((o.size === undefined ? 14 : o.size) * 1.2 * lines) };
    }
    // Penpot measures a new text later, and says 1 until then
    let shape = r.shape;
    for (const ms of measured ? [20, 40, 80, 160, 200] : []) {
      if (shape.height > 1) break;
      try {
        await sleep(ms);
        shape = (await api.getShape({ shapeId: r.shape.id })).shape;
      } catch {
        break; // the text is made: return what is known of it
      }
    }
    // no use in waiting for the next texts of this script, as in a tab in the background
    measured = shape.height > 1;
    return made(shape, o);
  });

  const icon = helper('icon', async (parent, name, options = {}) => {
    const o = check('icon', options, OPTIONS.icon, 'icon options');
    const parentId = parentOf('icon', parent);
    if (!Object.keys(icons).includes(name)) {
      throw new Error('ui.icon: no icon "' + name + '". Closest: ' + nearest(name).join(', '));
    }
    const size = o.size === undefined ? 24 : o.size;
    const color = o.color === undefined ? '#111111' : o.color;
    const p = at(o);
    if (typeof p.x !== 'number' || typeof p.y !== 'number') fail('icon', typeof p.x !== 'number' ? 'x' : 'y', 'must be a number');
    if (!/^#([0-9a-fA-F]{3}){1,2}$/.test(color)) fail('icon', 'color', 'must be "#rrggbb"');
    // read now: the parent may have been moved, by a layout or by the script
    const origin = (await api.getShape({ shapeId: parentId })).shape;
    // the first path is invisible and keeps the 24 px box, so the size is that of the box, not of the drawing
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none">'
      + '<path d="M0 0h24v24H0z" fill="none" stroke="none"/>'
      + icons[name].map((d) => '<path d="' + d + '" stroke="' + color + '" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>').join('')
      + '</svg>';
    const r = await api.importSvg({ svg, name: 'icon-' + name, parentId, x: origin.x + p.x, y: origin.y + p.y, width: size });
    return made(r.shape, o);
  });

  const frame = helper('frame', async (parent, options = {}) => {
    const o = check('frame', options, OPTIONS.frame, 'frame options');
    const parentId = parent === null ? undefined : parentOf('frame', parent); // only null is the page
    if (o.layout !== undefined && o.layout !== 'row' && o.layout !== 'column') fail('frame', 'layout', 'must be "row" or "column"');
    if (o.layout === undefined && (o.gap !== undefined || o.padding !== undefined)) fail('frame', o.gap === undefined ? 'padding' : 'gap', 'needs layout "row" or "column"');
    const flex = o.layout && clean({ dir: o.layout, rowGap: o.gap, columnGap: o.gap, verticalPadding: o.padding, horizontalPadding: o.padding });
    const p = at(o);
    const place = parentId ? { parentId, parentX: p.x, parentY: p.y } : { x: p.x, y: p.y };
    const r = await api.createBoard(clean({ ...place, ...paint('frame', o), flex }));
    return made(r.shape, o);
  });

  const small = { text: Object.freeze(text), icon: Object.freeze(icon) };
  return Object.freeze(step >= 1 ? small : { box: Object.freeze(box), ...small, frame: Object.freeze(frame) });
}

// The head stays on the first line, so line numbers do not move. The script stays the body of a
// function, so it may declare what it likes, `ui` too; __pwUi is hoisted and stands after the script,
// where its lines do not count.
const UI_HEAD = 'const ui=__pwUi(api,utils.sleep);return (async()=>{';

/** The icons are added only to a script that may draw one. */
export function addUi(source, code) {
  const icons = /icon/.test(code) ? JSON.stringify(UI_ICONS) : '{}';
  return { source: `${UI_HEAD}${source}\n})()\nfunction __pwUi(api,sleep){return (${makeUi.toString()})(api,${icons},sleep,${JSON.stringify(uiSet)})}`, headLength: UI_HEAD.length };
}

export const UI_PROMPT = `<ui_helpers>
Draw with ui.*; do not write your own helpers for boxes, texts, icons or frames. x and y are relative to the parent (an id, or what a helper returned).
- ui.frame(parent, { x, y, width, height, fill, radius, stroke, shadow, name, layout, gap, padding }): a board; layout "row" or "column" is flex; parent null: on the page.
- ui.box(parent, { x, y, width, height, fill, radius, stroke, shadow, name }): a rectangle.
- ui.text(parent, "words", { x, y, width, size, weight, color, align, name }): with width it wraps and takes its height.
- ui.icon(parent, "home", { x, y, size, color }): a built-in icon; names in describe-api({ names: ["ui"] }).
Each returns { id, x, y, width, height }. Colours "#rrggbb". A wrong option gives an error naming it.
const card = await ui.frame(boardId, { x: 16, y: 96, width: 358, height: 120, fill: "#ffffff", radius: 16, name: "Balance" });
const title = await ui.text(card, "Total balance", { x: 16, y: 16, size: 14, color: "#64748b" });
await ui.text(card, "€12,480.50", { x: 16, y: title.y + title.height + 4, size: 32, weight: 700 });
await ui.icon(card, "credit-card", { x: 310, y: 16, color: "#7c3aed" });
Use api.* for the rest.
</ui_helpers>
`;

export const UI_INDEX = 'ui:\n  ui.frame, ui.box, ui.text, ui.icon - drawing helpers (not on api); describe-api({ group: "ui" })';

export const UI_DOCS = `type Parent = string | Made;           // a shape id, or what a helper returned
type Made = { id: string; x: number; y: number; width: number; height: number };  // x, y relative to the parent
type Paint = { x?: number; y?: number; width?: number; height?: number; fill?: "#rrggbb"; radius?: number;
  stroke?: { color?: "#rrggbb"; width?: number };
  shadow?: { x?: number; y?: number; blur?: number; color?: "#rrggbb"; opacity?: number };
  name?: string; tokens?: { tokenName: string; attr: string }[] };  // tokens as in api.createRectangle
// In a frame with layout, x and y are not used: the layout places the children, and the returned x, y are not their place.
ui.frame(parent: Parent | null, options?: Paint & { layout?: "row" | "column"; gap?: number; padding?: number }): Promise<Made>;
ui.box(parent: Parent, options?: Paint): Promise<Made>;
ui.text(parent: Parent, text: string, options?: { x?: number; y?: number; width?: number; size?: number; weight?: number;
  color?: "#rrggbb"; align?: "left" | "center" | "right"; name?: string; tokens?: Paint["tokens"] }): Promise<Made>;
ui.icon(parent: Parent, name: IconName, options?: { x?: number; y?: number; size?: number; color?: "#rrggbb" }): Promise<Made>;  // size 24, color #111111
type IconName = ${Object.keys(UI_ICONS).map((n) => `"${n}"`).join(' | ')};`;

const smallPrompt = (set) => `<ui_helpers>
Draw texts and icons with ui.text and ui.icon, not your own helpers; boards and rectangles with api.createBoard and api.createRectangle. x, y are relative to the parent, a shape id (board.shape.id).
- ui.text(parent, "words", { x, y, width, size, weight, color, align, name }): with width it wraps and takes its height${set === 'U3' ? '; without, one line, no width returned' : ''}.
- ui.icon(parent, name, { x, y, size, color }): name is one of ${Object.keys(UI_ICONS).join(' ')}.
Each returns { id, x, y, width, height }. Colours "#rrggbb". A wrong option throws.
const { shape } = await api.createBoard({ parentId: boardId, parentX: 16, parentY: 96, width: 358, height: 120 });
const title = await ui.text(shape.id, "Total balance", { x: 16, y: 16, size: 14 });
await ui.icon(shape.id, "credit-card", { x: 310, y: title.y });
</ui_helpers>
`;

const SMALL_INDEX = 'ui:\n  ui.text, ui.icon - drawing helpers (not on api); describe-api({ group: "ui" })';

const SMALL_DOCS = UI_DOCS.split('\n').filter((line) => !/^ui\.frame|^ {2}shadow|^ {2}name\?|^type Paint|^ {2}stroke|^\/\/ In a frame/.test(line)).join('\n')
  .replace('// a shape id, or what a helper returned', '// a shape id (board.shape.id), or what a helper returned')
  .replace(/^ui\.box.*\n/m, '')
  .replace('Paint["tokens"]', '{ tokenName: string; attr: string }[]');

export const uiTexts = () => (uiSet === 'U0'
  ? { prompt: UI_PROMPT, docs: UI_DOCS, index: UI_INDEX }
  : { prompt: smallPrompt(uiSet), docs: SMALL_DOCS, index: SMALL_INDEX });
