// Code-mode prompt block (SRS-3 FR-8.1, FR-8.2, plan v2 WP-1.8 "M1 prompt block").
//
// buildCodeModePrompt({ surface?, tools?, engine?, ui?, singleTools?, hint? }) -> string
//   singleTools false: the agent has no single drawing tools (SRS-34 FR-6.1); hint: one more rule for it
//   ui: the agent's scripts have the `ui` drawing helpers (SRS-34 FR-5.5)
//   surface 'both' (default): rules + raw cheat sheet + api name list + both examples
//   surface 'api'           : no raw penpot cheat sheet or raw example (also forced when engine is 'quickjs')
//   surface 'penpot'        : no api list or facade example
//   tools: scriptable tool definitions in scope (default: all scriptable tools). The api list names
//          ONLY these, so the model is never told about functions the agent cannot call.
// estimatePromptTokens(text) -> rough token count (chars / 4).

import { scriptableTools } from '@/assets/tools/scriptableTools.js';
import { buildFunctionNames } from './naming.js';
import { UI_PROMPT } from './uiHelpers.js';

const SINGLE_TOOLS_RULE = '- Use run-script for bulk work (many shapes, loops, repeated rows); use the single tools for one-off edits.';
// SRS-34 FR-6.1: the rules of an agent that has no single tools; its instructions still name them
const SCRIPT_ONLY_RULES = `- Every change to the design goes through run-script, unless you have a direct tool for it; for one small edit write a script of a few lines.
- Tools your instructions name that you cannot call directly are api functions in a script: modify-text is api.modifyText.
- Read a shape (api.getShape) before you change it, change only what was asked, and keep its other fills, strokes and effects.`;

const RULES = `<code_mode>
You can run JavaScript with the run-script tool. Rules:
- Look shapes up by name (penpot.currentPage.findShapes({ name })) or use ids returned in this same conversation; never paste ids from memory. Compare shapes by .id, never with ===.
- Never create a board again without checking it does not already exist (findShapes by name) or reading createdShapeIds of the failed run.
- One script per coherent unit of work (for example one screen section); keep scripts small.
- Always pass description: one line, under 80 characters, starting with a verb, saying what the script does in the design (for example "Build the featured stays section with 3 hotel cards"). The user reads it in the chat to follow your work.
- console.log a short summary of what was done; return only the ids or values you need.
- If a script fails, read createdShapeIds in the result and inspect those shapes (get-shape or api.getShape) before recreating anything. Use onError: "rollback" only when partial output is useless.
- Never write while(true). In long loops call \`await utils.yield()\`.
- Scripts cannot use eval, Function, fetch, globalThis, constructor, import, setTimeout or other timers; use Date.now() for time and \`await utils.sleep(ms)\` to wait.
${SINGLE_TOOLS_RULE}
`;

const CHEAT_SHEET = `<penpot_api>
Raw Penpot plugin API (global \`penpot\`), usable in scripts:
- Create: penpot.createBoard(), createRectangle(), createEllipse(), createText("text") (may return null), createPath(). Shapes have id, name, type, x, y (absolute page coordinates), width, height.
- Size and position: shape.resize(w, h); shape.x = 10; shape.y = 20. Rotate: shape.rotation = 45.
- Corners and opacity: shape.borderRadius = 8; shape.opacity = 0.5.
- Fills: shape.fills = [{ fillColor: "#3366ff", fillOpacity: 1 }]. Strokes: shape.strokes = [{ strokeColor: "#222222", strokeWidth: 1, strokeAlignment: "inner" }]. Colors are "#rrggbb".
- Hierarchy: board.appendChild(child) (child position stays absolute: set x/y after appending, relative to the board origin plus board.x/board.y). board.clipContent clips. shape.remove() removes layers; originals, components and tokens need their tool.
- Flex layout: const flex = board.addFlexLayout(); flex.dir = "column" | "row"; flex.rowGap / columnGap = 12; flex.topPadding / horizontalPadding / verticalPadding = 16; flex.alignItems = "center"; flex.justifyContent = "start" | "center" | "space-between"; flex.horizontalSizing / verticalSizing = "fix" | "auto". A child's layoutChild.horizontalSizing = "fill" makes it stretch.
- Text: text.characters = "Hello"; text.fontSize = "16"; text.fontWeight = "700" (both STRINGS); text.fontFamily = "Inter"; text.align = "left" | "center" | "right"; text.verticalAlign; text.growType = "auto-width" | "auto-height" | "fixed"; text.fills = [{ fillColor: "#111111" }]. For centered text in a board use growType "fixed" and the board's width. New size or words need no resize; resize can stop a box growing, so set growType again after it.
- Find: penpot.currentPage.findShapes({ name: "Card" }); penpot.currentPage.getShapeById(id) (null if missing). penpot.selection is the array of selected shapes.
- Vector art: penpot.createShapeFromSvg(svgString) creates a group from inline SVG (icons, illustrations); the shape keeps the SVG size, so call shape.resize(w, h) after. Also: penpot.group([a, b]), shape.clone(), shape.shadows = [{ style: "drop-shadow", offsetX: 0, offsetY: 4, blur: 12, spread: 0, color: { color: "#000000", opacity: 0.12 } }], gradient fills { fillColorGradient: { type: "linear", startX: 0, startY: 0, endX: 1, endY: 1, width: 1, stops: [{ color: "#4f46e5", offset: 0 }, { color: "#06b6d4", offset: 1 }] } }.
- Do not use penpot.history, penpot.ui, penpot.on, storage or file APIs; they are blocked.
</penpot_api>
`;

const EXAMPLE_RAW = `<example name="raw">
// A card board with a title, created with the raw API
const card = penpot.createBoard();
card.name = "Card"; card.x = 100; card.y = 100; card.resize(320, 120);
card.fills = [{ fillColor: "#ffffff" }]; card.borderRadius = 12;
const title = penpot.createText("Title");
card.appendChild(title);
title.x = card.x + 16; title.y = card.y + 16; title.fontSize = "20"; title.fontWeight = "700";
console.log("card created");
return { cardId: card.id };
</example>
`;

const EXAMPLE_API = `<example name="facade">
// Five rows in a board, using the api facade (ids come from payload.shape.id)
const board = await api.createBoard({ name: "List", x: 0, y: 0, width: 390, height: 400, fills: [{ fillColor: "#f5f5f5" }] });
const boardId = board.shape.id;
const ids = [];
for (const i of utils.range(5)) {
  const row = await api.createText({ characters: "Task " + (i + 1), parentId: boardId, parentX: 16, parentY: 16 + i * 40, growType: "auto-width" });
  ids.push(row.shape.id);
}
console.log("created " + ids.length + " rows");
return { boardId, ids };
</example>
`;

// Raw calls to avoid, each with the api tool to use instead.
const RAW_WARNINGS = {
  'apply-tokens': (fn) => `Tokens: use api.${fn}. shape.applyToken removes a token that is already applied and applies late.`,
  'create-library-colors': (fn) => `Library colours: use api.${fn} (a colour without a name stops the file from saving and cannot be deleted).`,
  'place-component': (fn) => `Components: use api.${fn} to place a copy (variant and texts in one call). Do not detach a copy (shape.detach()) unless the user asks or nothing else can do the task; then say so in your reply.`,
};

export function estimatePromptTokens(text) {
  return Math.ceil(String(text ?? '').length / 4);
}

export function buildCodeModePrompt({ surface = 'both', tools = scriptableTools, engine, ui = false, singleTools = true, hint } = {}) {
  const effective = engine === 'quickjs' ? 'api' : surface;
  const showRaw = effective !== 'api';
  const showApi = effective !== 'penpot';
  const parts = [singleTools ? RULES : RULES.replace(SINGLE_TOOLS_RULE, () => [SCRIPT_ONLY_RULES, hint].filter(Boolean).join('\n'))];
  if (showRaw) {
    // only in-scope tools are named, like the api list below
    const names = buildFunctionNames(tools.map((t) => t.id));
    const warnings = Object.entries(RAW_WARNINGS)
      .filter(([id]) => surface !== 'penpot' && names.has(id))
      .map(([id, text]) => `- ${text(names.get(id))}\n`)
      .join('');
    parts.push(CHEAT_SHEET.replace('</penpot_api>', () => `${warnings}</penpot_api>`));
  }
  if (showApi) {
    const names = buildFunctionNames(scriptableTools.map((t) => t.id));
    const byGroup = new Map();
    for (const t of tools) {
      const g = t.group || 'other';
      if (!byGroup.has(g)) byGroup.set(g, []);
      byGroup.get(g).push(names.get(t.id) || t.id);
    }
    const list = [...byGroup].map(([g, fns]) => `${g}: ${fns.join(', ')}`).join('\n');
    parts.push(
      `<api_functions>\nAsync functions on \`api\` (args are the same as the tool of that name in kebab-case; each returns the tool payload and throws on failure). Call describe-api({ names | group }) for signatures. Helpers: utils.range, chunk, clamp, lerp, hexToRgb, rgbToHex, lighten, darken, grid, sleep, yield.\n${list}\n</api_functions>\n`
    );
    if (ui) parts.push(UI_PROMPT);
  }
  if (showRaw) parts.push(EXAMPLE_RAW);
  if (showApi) parts.push(EXAMPLE_API);
  parts.push('</code_mode>\n');
  return parts.join('\n');
}
