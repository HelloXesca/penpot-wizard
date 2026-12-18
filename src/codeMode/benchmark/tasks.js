// Benchmark tasks (SRS-3 AC-2, WP-3.3). Each task has
//   id, title, prompt          what the agent is asked (names and colours are specified so that the
//                              checker is deterministic and both arms are judged identically)
//   solution()                 the reference shape tree (used by the dry-run scripted model and the tests)
//   check(snapshot) -> { passed, failed: string[], total }   automatic checker over the fake page
//
// Snapshot = benchHost.snapshot(): live shapes as { id, type: 'board'|'rect'|'ellipse'|'text'|..., name,
// x, y, width, height (absolute), fills, parentId, characters?, ... }. The fake does not model
// corner radius semantics, so "rounded" is asked for in the prompt but not checked.

const norm = (c) => String(c ?? '').toLowerCase();
export const fillOf = (s) => norm(s?.fills?.[0]?.fillColor);
const byName = (snap, name) => snap.filter((s) => s.name === name);
const kids = (snap, id) => snap.filter((s) => s.parentId === id);
const topLevel = (snap) => {
  const ids = new Set(snap.map((s) => s.id));
  return snap.filter((s) => !ids.has(s.parentId));
};
const inside = (child, box) => child.x >= box.x - 0.5 && child.y >= box.y - 0.5
  && child.x + child.width <= box.x + box.width + 0.5 && child.y + child.height <= box.y + box.height + 0.5;

function makeChecker(fn) {
  return (snapshot) => {
    const failed = [];
    let total = 0;
    const ok = (cond, label) => {
      total += 1;
      if (!cond) failed.push(label);
      return !!cond;
    };
    try {
      fn(snapshot, ok);
    } catch (e) {
      total += 1;
      failed.push(`checker error: ${e.message}`);
    }
    return { passed: failed.length === 0, failed, total };
  };
}

const node = (kind, name, x, y, width, height, extra = {}) => ({ kind, name, x, y, width, height, children: [], ...extra });

// ---------------------------------------------------------------------------
// T1 pricing-card-grid

const PLANS = [
  { card: 'Card Basic', title: 'Basic', price: '$9', features: ['1 project', '2 users', 'Email support', '1 GB storage'] },
  { card: 'Card Pro', title: 'Pro', price: '$29', features: ['10 projects', '10 users', 'Priority support', '50 GB storage'] },
  { card: 'Card Team', title: 'Team', price: '$99', features: ['Unlimited projects', '100 users', 'Phone support', '1 TB storage'] },
];

function pricingSolution() {
  const grid = node('board', 'Pricing Grid', 0, 0, 1080, 520, { fill: '#F3F4F6' });
  PLANS.forEach((p, i) => {
    const cx = 40 + i * 340;
    const card = node('board', p.card, cx, 40, 320, 440, { fill: '#FFFFFF', radius: 16 });
    card.children.push(node('text', 'Title', cx + 20, 60, 280, 32, { text: p.title, fill: '#111827' }));
    card.children.push(node('text', 'Price', cx + 20, 104, 280, 48, { text: p.price, fill: '#111827' }));
    p.features.forEach((f, j) => card.children.push(node('text', `Feature ${j + 1}`, cx + 20, 170 + j * 36, 280, 24, { text: f, fill: '#374151' })));
    card.children.push(node('rect', 'Divider', cx + 20, 330, 280, 2, { fill: '#E5E7EB' }));
    card.children.push(node('rect', 'Button', cx + 20, 400, 280, 48, { fill: '#4F46E5', radius: 8 }));
    card.children.push(node('text', 'Button Label', cx + 100, 412, 120, 24, { text: 'Choose plan', fill: '#FFFFFF' }));
    grid.children.push(card);
  });
  return grid;
}

const checkPricing = makeChecker((snap, ok) => {
  const grids = byName(snap, 'Pricing Grid');
  ok(grids.length === 1, 'exactly one board named "Pricing Grid"');
  const grid = grids[0];
  ok(grid && grid.type === 'board', '"Pricing Grid" is a board');
  ok(snap.length >= 30, `at least 30 shapes (found ${snap.length})`);
  ok(snap.length <= 45, `no runaway duplicates (found ${snap.length} shapes, max 45)`);
  const cards = PLANS.map((p) => byName(snap, p.card));
  const found = cards.map((c) => c[0]);
  ok(cards.every((c) => c.length === 1), 'one board for each of Card Basic / Card Pro / Card Team');
  ok(grid && found.every((c) => c && c.parentId === grid.id), 'all cards are children of "Pricing Grid"');
  ok(found.every((c) => c && c.type === 'board'), 'cards are boards');
  ok(found.every(Boolean) && found.every((c) => c.y === found[0].y), 'cards share the same y (a row)');
  ok(found.every(Boolean) && found[0].x < found[1].x && found[1].x < found[2].x, 'cards are ordered left to right');
  PLANS.forEach((p, i) => {
    const card = found[i];
    if (!card) return;
    const c = kids(snap, card.id);
    const named = (n) => c.filter((s) => s.name === n);
    ok(fillOf(card) === '#ffffff', `${p.card} fill is #FFFFFF`);
    ok(named('Title').length === 1 && named('Title')[0].characters === p.title, `${p.card} has Title "${p.title}"`);
    ok(named('Price').length === 1 && String(named('Price')[0].characters).startsWith('$'), `${p.card} has a Price starting with $`);
    ok(c.filter((s) => /^Feature \d$/.test(s.name) && s.type === 'text').length === 4, `${p.card} has exactly 4 feature texts`);
    ok(named('Divider').length === 1 && named('Divider')[0].type === 'rect', `${p.card} has a Divider rectangle`);
    const b = named('Button');
    ok(b.length === 1 && b[0].type === 'rect' && fillOf(b[0]) === '#4f46e5', `${p.card} has a Button rectangle filled #4F46E5`);
    ok(named('Button Label').length === 1 && named('Button Label')[0].type === 'text', `${p.card} has a Button Label text`);
  });
});

// ---------------------------------------------------------------------------
// T2 mobile-todo-screen

const TASKS_TEXT = ['Buy groceries', 'Call the bank', 'Finish report', 'Book flights', 'Water plants', 'Read a chapter'];

function todoSolution() {
  const screen = node('board', 'Todo Screen', 0, 0, 390, 844, { fill: '#FFFFFF' });
  const header = node('board', 'Header', 0, 0, 390, 96, { fill: '#4F46E5' });
  header.children.push(node('text', 'Header Title', 16, 48, 240, 32, { text: 'My Tasks', fill: '#FFFFFF' }));
  screen.children.push(header);
  TASKS_TEXT.forEach((t, i) => {
    const row = node('board', `Task Row ${i + 1}`, 16, 112 + i * 68, 358, 56, { fill: '#F3F4F6', radius: 8 });
    row.children.push(node('rect', 'Checkbox', 32, 128 + i * 68, 24, 24, { fill: '#FFFFFF', radius: 4 }));
    row.children.push(node('text', 'Task Label', 72, 130 + i * 68, 260, 20, { text: t, fill: '#111827' }));
    screen.children.push(row);
  });
  const add = node('board', 'Add Button', 318, 690, 56, 56, { fill: '#4F46E5', radius: 28 });
  add.children.push(node('text', 'Add Label', 338, 704, 16, 28, { text: '+', fill: '#FFFFFF' }));
  screen.children.push(add);
  const tabs = node('board', 'Tab Bar', 0, 772, 390, 72, { fill: '#F9FAFB' });
  ['Home', 'Tasks', 'Profile'].forEach((t, i) => tabs.children.push(node('text', `Tab ${t}`, 40 + i * 120, 796, 80, 24, { text: t, fill: '#374151' })));
  screen.children.push(tabs);
  return screen;
}

const checkTodo = makeChecker((snap, ok) => {
  const screens = byName(snap, 'Todo Screen');
  ok(screens.length === 1, 'exactly one board named "Todo Screen"');
  const screen = screens[0];
  if (!screen) return;
  ok(screen.type === 'board' && screen.width === 390 && screen.height === 844, 'screen is a 390x844 board');
  ok(topLevel(snap).includes(screen), 'screen is at the top level of the page');
  const direct = kids(snap, screen.id);
  const header = direct.find((s) => s.name === 'Header');
  ok(header && header.type === 'board', 'Header board inside the screen');
  ok(header && kids(snap, header.id).some((s) => s.type === 'text' && s.characters), 'Header contains a title text');
  const rows = direct.filter((s) => /^Task Row \d+$/.test(s.name));
  ok(rows.length === 6, `6 task rows inside the screen (found ${rows.length})`);
  ok(rows.every((r) => {
    const c = kids(snap, r.id);
    return c.some((s) => s.name === 'Checkbox' && s.type === 'rect') && c.some((s) => s.name === 'Task Label' && s.type === 'text' && s.characters);
  }), 'every row has a Checkbox rectangle and a non-empty Task Label text');
  ok(rows.length > 1 && rows.every((r) => r.y !== undefined) && new Set(rows.map((r) => r.y)).size === rows.length, 'rows are stacked at distinct y');
  const add = direct.find((s) => s.name === 'Add Button');
  ok(add && ['board', 'rect', 'ellipse'].includes(add.type), 'Add Button inside the screen');
  ok(add && add.x + add.width / 2 > screen.x + screen.width / 2 && add.y > screen.y + screen.height / 2, 'Add Button floats in the lower right half');
  const bar = direct.find((s) => s.name === 'Tab Bar');
  ok(bar && bar.type === 'board', 'Tab Bar board inside the screen');
  ok(bar && Math.abs(bar.y + bar.height - (screen.y + screen.height)) <= 0.5 && bar.width === 390, 'Tab Bar spans the bottom edge');
  ok(bar && kids(snap, bar.id).filter((s) => s.type === 'text' && /^Tab /.test(s.name)).length >= 3, 'Tab Bar has at least 3 tab labels');
  const inScreen = snap.filter((s) => s !== screen);
  ok(inScreen.every((s) => inside(s, screen)), 'every shape lies inside the screen bounds');
});

// ---------------------------------------------------------------------------
// T3 icon-grid

const PALETTE = ['#EF4444', '#F59E0B', '#10B981', '#3B82F6', '#8B5CF6'];

function iconSolution() {
  const grid = node('board', 'Icon Grid', 0, 0, 440, 344, { fill: '#FFFFFF' });
  for (let n = 1; n <= 20; n++) {
    const col = (n - 1) % 5;
    const row = Math.floor((n - 1) / 5);
    const x = 20 + col * 80;
    const y = 20 + row * 80;
    grid.children.push(node('rect', `Tile ${n}`, x, y, 64, 64, { fill: PALETTE[(n - 1) % 5], radius: 12 }));
    grid.children.push(node('text', `Label ${n}`, x + 24, y + 20, 20, 24, { text: String(n), fill: '#FFFFFF' }));
  }
  return grid;
}

const checkIcons = makeChecker((snap, ok) => {
  const grids = byName(snap, 'Icon Grid');
  ok(grids.length === 1 && grids[0].type === 'board', 'exactly one board named "Icon Grid"');
  const grid = grids[0];
  if (!grid) return;
  const tiles = [];
  for (let n = 1; n <= 20; n++) tiles.push(byName(snap, `Tile ${n}`));
  ok(tiles.every((t) => t.length === 1 && t[0].type === 'rect'), 'rectangles Tile 1..Tile 20 exist once each');
  const T = tiles.map((t) => t[0]).filter(Boolean);
  ok(T.length === 20 && T.every((t) => t.parentId === grid.id), 'all tiles are children of "Icon Grid"');
  ok(new Set(T.map((t) => t.x)).size === 5 && new Set(T.map((t) => t.y)).size === 4, 'tiles form 5 columns x 4 rows');
  ok(T.length === 20 && T.every((t, i) => t.x === T[i % 5].x && t.y === T[Math.floor(i / 5) * 5].y), 'tiles are numbered row by row');
  ok(T.every((t) => /^#[0-9a-f]{6}$/.test(fillOf(t))), 'every tile has a #rrggbb fill');
  ok(new Set(T.map(fillOf)).size >= 3, 'at least 3 distinct tile colours');
  const labels = snap.filter((s) => s.type === 'text' && /^Label \d+$/.test(s.name));
  ok(labels.length === 20, `20 label texts (found ${labels.length})`);
  ok(labels.every((l) => l.parentId === grid.id), 'labels are children of "Icon Grid"');
  const texts = labels.map((l) => l.characters).sort((a, b) => Number(a) - Number(b));
  ok(texts.join(',') === Array.from({ length: 20 }, (_, i) => String(i + 1)).join(','), 'label texts are 1..20');
  ok(T.length === 20 && T.every((t, i) => {
    const l = byName(snap, `Label ${i + 1}`)[0];
    return l && l.characters === String(i + 1) && l.x >= t.x && l.x <= t.x + t.width && l.y >= t.y && l.y <= t.y + t.height;
  }), 'each Label n sits on Tile n');
  ok(snap.length <= 45, `no runaway duplicates (found ${snap.length} shapes, max 45)`);
});

// ---------------------------------------------------------------------------

export const TASKS = [
  {
    id: 'pricing-card-grid',
    title: 'Pricing card grid (31 shapes)',
    prompt: [
      'Create a pricing section in Penpot: one board named "Pricing Grid" (1080x520, fill #F3F4F6) at x=0, y=0 that contains three pricing cards side by side in one row.',
      'The cards are boards named "Card Basic", "Card Pro" and "Card Team" (320x440, fill #FFFFFF, rounded corners 16), at y=40, left to right with 20 px between them, starting at x=40.',
      'Every card contains, in this order: a text named "Title" with the plan name (Basic, Pro, Team); a text named "Price" ("$9", "$29", "$99"); exactly four texts named "Feature 1" to "Feature 4" with short feature descriptions;',
      'a rectangle named "Divider" (280x2, fill #E5E7EB); a rectangle named "Button" (280x48, fill #4F46E5, rounded 8); and a text named "Button Label" saying "Choose plan" placed on the button.',
      'Place every shape inside its parent board. Do not create anything else. Reply "done" when finished.',
    ].join(' '),
    solution: pricingSolution,
    check: checkPricing,
  },
  {
    id: 'mobile-todo-screen',
    title: 'Mobile to-do screen (27 shapes)',
    prompt: [
      'Create a mobile to-do list screen in Penpot: a board named "Todo Screen", 390x844, fill #FFFFFF, at x=0, y=0.',
      'Inside it: a board "Header" (390x96 at the top, fill #4F46E5) containing a text "Header Title" ("My Tasks");',
      'six boards "Task Row 1" to "Task Row 6" (358x56, fill #F3F4F6, stacked vertically below the header with 12 px gaps, 16 px from the left edge), each containing a rectangle "Checkbox" (24x24, fill #FFFFFF) and a text "Task Label" with a task description;',
      'a floating add button, a board "Add Button" (56x56, fill #4F46E5, round) in the lower right above the tab bar, containing a text "Add Label" ("+");',
      'and a bottom tab bar, a board "Tab Bar" (390x72, fill #F9FAFB) flush with the bottom edge of the screen, containing three texts "Tab Home", "Tab Tasks" and "Tab Profile".',
      'Keep every shape inside the screen bounds and inside its parent board. Do not create anything else. Reply "done" when finished.',
    ].join(' '),
    solution: todoSolution,
    check: checkTodo,
  },
  {
    id: 'icon-grid',
    title: 'Icon grid 5x4 (41 shapes)',
    prompt: [
      'Create a board named "Icon Grid" (440x344, fill #FFFFFF) at x=0, y=0 containing a grid of 20 coloured rounded squares in 5 columns and 4 rows, numbered row by row.',
      'Tile n is a rectangle named "Tile n" (64x64, rounded 12) at column (n-1)%5, row floor((n-1)/5), with its top-left corner at x=20+column*80, y=20+row*80 on the board.',
      'Use at least three different fill colours (for example #EF4444, #F59E0B, #10B981, #3B82F6, #8B5CF6).',
      'Every tile has a text named "Label n" whose characters are the number n (1 to 20), centred on the tile. All shapes are children of the "Icon Grid" board. Do not create anything else. Reply "done" when finished.',
    ].join(' '),
    solution: iconSolution,
    check: checkIcons,
  },
];

export const TASK_IDS = TASKS.map((t) => t.id);
export const getTask = (id) => TASKS.find((t) => t.id === id) || null;

/** Depth-first list of tree nodes with their parent index, parents before children. */
export function flattenTree(root) {
  const flat = [];
  const walk = (n, parent) => {
    const index = flat.length;
    flat.push({ kind: n.kind, name: n.name, x: n.x, y: n.y, width: n.width, height: n.height, fill: n.fill, text: n.text, radius: n.radius, parent });
    n.children.forEach((c) => walk(c, index));
  };
  walk(root, -1);
  return flat;
}
