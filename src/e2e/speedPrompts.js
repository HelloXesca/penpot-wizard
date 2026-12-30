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
  C: Object.freeze({ id: 'C', agentId: 'modifier', text: EDIT, needs: 'resultOfA' }),
  D: Object.freeze({ id: 'D', agentId: 'penpot-wizard', text: null, needs: 'searchResults' }),
});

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
