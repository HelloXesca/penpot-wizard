// E2E-only (SRS-34 FR-1.2). The four fixed prompts of the speed runs, and the scripts that draw the
// screen prompt D starts from. Pure: no store is imported here.
import { searchResults } from '@/plugin/__tests__/srs17Fixtures';

// The Nova Bank brief, line by line, as stored in .gluecharm/docs/plans/m5-results/gallery/p1.txt.
const BRIEF_INTRO = 'Design a fintech mobile banking app called "Nova Bank" as FOUR separate 390x844 phone screens side by side (boards "1 Dashboard", "2 Transactions", "3 Send Money", "4 Card"), 60px apart. Dark navy + electric violet + mint accents.';
const DASHBOARD = '1 Dashboard: greeting with avatar, total balance card with gradient, quick-action row (Send, Request, Top up, More) with icons, a spending donut chart drawn as SVG with a legend, bottom tab bar with icons.';
const TRANSACTIONS = '2 Transactions: search bar, filter chips, grouped list (Today/Yesterday) of 7 transactions with merchant icons, amounts (green for income, red for spending), and a small weekly bar chart on top.';
const SEND_MONEY = '3 Send Money: recipient avatars row, big amount keypad display, numeric keypad, note field, "Send" button.';
const CARD = '4 Card: a virtual debit card illustration (chip, network logo, number), card controls toggles (Freeze, Online payments, Contactless), spending limit progress bar and a transactions mini list.';
const BRIEF_RULES = 'Use real vector ICONS and ILLUSTRATIONS built with penpot.createShapeFromSvg (inline SVG strings), gradient rectangles as image placeholders, rounded cards with soft shadows, a consistent palette, and clearly named layers. Build directly on the current page. Work in several run-script calls (about one per screen or section) and verify at the end that everything exists and nothing overflows its board. Work fully autonomously: do not ask for confirmation or stop to report progress; keep going until everything is completely built, then give a short final summary.';

const BRIEF = [BRIEF_INTRO, DASHBOARD, TRANSACTIONS, SEND_MONEY, CARD, BRIEF_RULES].join('\n');
const ONE_SCREEN_INTRO = 'Design a fintech mobile banking app called "Nova Bank" as ONE 390x844 phone screen, board "1 Dashboard". Dark navy + electric violet + mint accents.';
const EDIT = 'On the board "1 Dashboard" on this page: change the violet accent colour to #0F766E everywhere it is used, and set the space between the main sections to 24 px. Do not add or remove anything.';

/** `needs` is what has to be on the page before the run. D's text has shape ids, so it is made at run time. */
export const SPEED_PROMPTS = Object.freeze({
  A: Object.freeze({ id: 'A', agentId: 'drawer', text: [ONE_SCREEN_INTRO, DASHBOARD, BRIEF_RULES].join('\n'), needs: null }),
  B: Object.freeze({ id: 'B', agentId: 'web-projects-director', text: BRIEF, needs: null }),
  C: Object.freeze({ id: 'C', agentId: 'modifier', text: EDIT, needs: 'resultOfA', checklist: () => EDIT_1 }),
  D: Object.freeze({ id: 'D', agentId: 'penpot-wizard', text: null, needs: 'searchResults' }),
});

// SRS-34 FR-6.3, the quality gate: five fixed edits (C is the first) and five fixed components. Each
// checklist is a list of expressions a script evaluates on the page; only how many hold is kept.
const PRELUDE = `const all = penpot.currentPage.findShapes();
const one = (name) => all.find((s) => s.name === name);
const fill = (s) => String(s?.fills?.[0]?.fillColor ?? '').toLowerCase();
const inside = (s) => (s ? [s, ...Array.from(s.children ?? []).flatMap(inside)] : []);
const texts = (s) => inside(s).filter((x) => x.type === 'text');
const mains = all.filter((s) => s.isComponentMainInstance?.());`;

const flatten = (n) => [n, ...(n.children ?? []).flatMap(flatten)];
/** The values the fixture screen of the edits was drawn with, by name and place. */
const drawn = () => flatten(plain(searchResults().children[0]));
const keyOf = 's.name + "|" + s.x + "|" + s.y';
const before = (value) => JSON.stringify(Object.fromEntries(drawn().map((n) => [`${n.name}|${n.x}|${n.y}`, value(n)])));
const sizeOfText = (name) => Number(drawn().find((n) => n.name === name).fontSize);

/** Violet, the accent of the Nova Bank screens: hue 245 to 295 with some colour in it. */
const VIOLET = `const violet = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b); const d = max - Math.min(r, g, b);
  if (!(d / max > 0.35)) return false;
  const h = 60 * (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4);
  return h >= 245 && h <= 295;
};
const colours = all.flatMap((s) => [
  ...Array.from(s.fills ?? []).flatMap((f) => [f.fillColor, ...(f.fillColorGradient?.stops ?? []).map((x) => x.color)]),
  ...Array.from(s.strokes ?? []).map((x) => x.strokeColor),
]).filter(Boolean).map((c) => String(c).toLowerCase());`;

const EDIT_1 = { prelude: VIOLET, checks: ['!!one("1 Dashboard")', 'colours.includes("#0f766e")', '!colours.some(violet)'] };

const EDITS = {
  E2: {
    text: 'On this page, on the board "Search Results": change the colour of the "View map button" and of the "Sort chip" to #0F766E.',
    checklist: () => ({
      prelude: `const was = ${before((n) => String(n.fills[0]?.fillColor ?? '').toLowerCase())};`,
      checks: [
        'fill(one("View map button")) === "#0f766e"',
        'fill(one("Sort chip")) === "#0f766e"',
        `all.every((s) => ["View map button", "Sort chip"].includes(s.name) || was[${keyOf}] === undefined || was[${keyOf}] === fill(s))`,
      ],
    }),
  },
  E3: {
    text: 'On this page, on the board "Search Results": make the names of the doctors in the results 2 px larger. Keep every card as it is otherwise.',
    checklist: () => ({
      prelude: `const was = ${before((n) => String(n.fontSize ?? ''))};`,
      checks: [
        `Number(one("Dr. Ana Ruiz")?.fontSize) === ${sizeOfText('Dr. Ana Ruiz') + 2}`,
        `Number(one("Dr. Li Wei")?.fontSize) === ${sizeOfText('Dr. Li Wei') + 2}`,
        `all.every((s) => s.type !== "text" || ["Dr. Ana Ruiz", "Dr. Li Wei"].includes(s.name) || was[${keyOf}] === undefined || was[${keyOf}] === String(s.fontSize))`,
      ],
    }),
  },
  E4: {
    // the cards of the fixture are 42 px apart
    text: 'On this page, on the board "Search Results": put 8 px more space between the result cards "Card 1" and "Card 2".',
    checklist: () => ({
      prelude: '',
      checks: [
        'one("Card 1")?.y === 244',
        'one("Card 2")?.y - (one("Card 1")?.y + one("Card 1")?.height) === 50',
        'texts(one("Card 2")).some((t) => t.name === "Dr. Li Wei" && t.y - one("Card 2").y === 15)',
      ],
    }),
  },
  E5: {
    text: 'On this page, on the board "Search Results": add a small label "Sponsored" to the first result, in the style of the other small labels.',
    checklist: () => ({
      prelude: 'const label = all.find((s) => s.type === "text" && s.characters === "Sponsored");',
      checks: [
        '!!label',
        'Number(label?.fontSize) === 14',
        'inside(one("Card 1")).some((s) => s.id === label?.id)',
        `all.length >= ${drawn().length + 1} && all.length <= ${drawn().length + 2}`,
      ],
    }),
  },
};

const COMPONENT_RULES = 'Create it as a component. Work fully autonomously: do not ask for confirmation.';
const component = (text, checks) => ({ text: `${text} ${COMPONENT_RULES}`, checklist: () => ({ prelude: '', checks }) });
const COMPONENTS = {
  K1: component('A button "Continue", 160 x 48, corner radius 12, with the variants default (fill #6D28D9, white text), hover (fill #5B21B6) and disabled (fill #CBD5E1, text #64748B).', [
    'all.some((s) => s.isVariantContainer?.() && Array.from(s.children).length === 3)',
    'mains.length >= 3',
    '["#6d28d9", "#5b21b6", "#cbd5e1"].every((c) => mains.some((m) => inside(m).some((s) => fill(s) === c)))',
  ]),
  K2: component('A text field, 320 wide: a label "Email" above an input box with a 1 px border #DC2626 and corner radius 8, and below it the error text "Enter a valid email" in #DC2626.', [
    'mains.length >= 1',
    'mains.some((m) => ["Email", "Enter a valid email"].every((w) => texts(m).some((t) => t.characters === w)))',
    'mains.some((m) => inside(m).some((s) => Array.from(s.strokes ?? []).some((x) => String(x.strokeColor).toLowerCase() === "#dc2626")))',
  ]),
  K3: component('A card, 320 wide, white with corner radius 16: a picture placeholder 320 x 160 in #CBD5E1, the title "Weekend in Girona", two lines of text "Two nights by the river." and "Breakfast included.", and a button "Book".', [
    'mains.length >= 1',
    'mains.some((m) => ["Weekend in Girona", "Book"].every((w) => texts(m).some((t) => t.characters === w)))',
    'mains.some((m) => ["Two nights by the river.", "Breakfast included."].every((w) => texts(m).some((t) => t.characters.includes(w))))',
    'mains.some((m) => inside(m).some((s) => s.type !== "text" && fill(s) === "#cbd5e1"))',
  ]),
  K4: component('A tab bar, 390 x 72, white, with four items "Home", "Search", "Cards" and "Profile", each an icon above its label. "Home" is active: its icon and label are #6D28D9, the others #64748B.', [
    'mains.length >= 1',
    'mains.some((m) => ["Home", "Search", "Cards", "Profile"].every((w) => texts(m).some((t) => t.characters === w)))',
    'mains.some((m) => texts(m).some((t) => t.characters === "Home" && fill(t) === "#6d28d9"))',
    'mains.some((m) => ["Search", "Cards", "Profile"].every((w) => texts(m).some((t) => t.characters === w && fill(t) === "#64748b")))',
  ]),
  K5: component('An avatar: a circle of 48 px in #DDD6FE with the initials "AR", the name "Ana Ruiz" to its right and a status dot of 12 px in #16A34A on the lower right of the circle.', [
    'mains.length >= 1',
    'mains.some((m) => ["AR", "Ana Ruiz"].every((w) => texts(m).some((t) => t.characters === w)))',
    'mains.some((m) => ["#ddd6fe", "#16a34a"].every((c) => inside(m).some((s) => fill(s) === c)))',
  ]),
};

const gateRuns = (list, agentId, needs) => Object.fromEntries(Object.entries(list)
  .map(([id, x]) => [id, Object.freeze({ id, agentId, needs, ...x })]));

/** The other nine runs of the gate, asked for with `speed` like A to D. */
export const GATE_PROMPTS = Object.freeze({
  ...gateRuns(EDITS, 'modifier', 'searchResults'),
  ...gateRuns(COMPONENTS, 'component-builder', null),
});

/** The script that reads a run's checklist from the page. It answers { passed, total }. */
export function checklistScript(run) {
  const { prelude, checks } = run.checklist();
  return `${PRELUDE}
${prelude}
const checks = [${checks.map((c) => `() => ${c}`).join(',\n')}];
const held = (check) => { try { return check() === true; } catch { return false; } };
return { passed: checks.filter(held).length, total: checks.length };`;
}

/** Cleaning is allowed only on a page whose name starts with this. */
export const SPEED_PAGE_PREFIX = 'E2E-speed';

const plain = (n) => ({
  type: n.type, name: n.name, x: n.x, y: n.y, width: n.width, height: n.height,
  fills: (n.fills ?? []).filter((f) => f.kind === 'solid').map((f) => ({ fillColor: f.color, fillOpacity: f.opacity })),
  ...(n.type === 'text' ? { characters: n.characters, fontSize: n.fontSize, align: n.align } : {}),
  children: (n.children ?? []).map(plain),
});

/** Script text that draws a lint tree (boards, rectangles, texts). A page node gives its children only. */
export function fixtureScript(tree) {
  const nodes = (tree.isPage ? tree.children : [tree]).map(plain);
  return `const nodes = ${JSON.stringify(nodes)};
let created = 0;
const draw = (node, parent) => {
  const shape = node.type === 'text' ? penpot.createText(node.characters)
    : node.type === 'board' ? penpot.createBoard() : penpot.createRectangle();
  if (!shape) throw new Error('Not created: ' + node.name);
  shape.name = node.name;
  if (node.type === 'text') {
    shape.fontSize = String(node.fontSize);
    shape.align = node.align;
  }
  shape.resize(node.width, node.height);
  if (node.type === 'text') shape.growType = 'fixed';
  shape.fills = node.fills;
  // appended first: the position set afterwards is the one on the page
  if (parent) parent.appendChild(shape);
  shape.x = node.x;
  shape.y = node.y;
  created += 1;
  for (const child of node.children) draw(child, shape);
};
for (const node of nodes) draw(node, null);
return { created };`;
}

/** Prompt D: the Search Results screen of SRS-17. */
export const searchResultsScript = () => fixtureScript(searchResults());
