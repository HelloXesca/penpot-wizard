// A second source of random screens (SRS-34 part 6.3, after the third review): desktop and phone pages with tables,
// forms, price cards, charts, auto layout rows and grids, and dialogs over a scrim. `screen(seed, 0)` is the screen as
// it was meant, `screen(seed, 1)` the same with hand mistakes. The judge compares a change with what was meant. It is
// kept apart from randomScreens.js on purpose, and uses nothing of the code under test.
import { board, ellipse, page, rect, rng, text } from '../../plugin/__tests__/beautyFixtures'

const indexTree = (tree) => {
  const out = new Map()
  const walk = (node) => {
    out.set(node.id, { node })
    for (const c of node.children ?? []) walk(c)
  }
  walk(tree)
  return out
}

const F = (c, o = 1) => ({ fills: [{ kind: "solid", color: c, opacity: o }] });
export function screen(seed, k = 1, dialogs = true) {
  const r = rng(seed * 7919 + 13), pick = (a) => a[Math.floor(r() * a.length)], j = (p, m) => {
    const a = r(), b = r();
    return a < p ? Math.round((b * 2 - 1) * m) * k : 0;
  };
  const desk = r() < 0.55, W = desk ? 1280 : 390, H = desk ? 860 : 844;
  const top = [];
  let n = 0;
  const id = (s) => `${s}${++n}`;
  const TX = (i, x, y2, s, fs, o = {}) => {
    const w = Math.round(s.length * fs * 0.54 * 10) / 10, h = Math.round(fs * 1.3);
    const al = o.al ?? "left", bw = o.bw ?? w, bh = o.bh ?? h;
    const bx = al === "right" ? x - bw : al === "center" ? x - bw / 2 : x;
    const ix = al === "right" ? x - w : al === "center" ? x - w / 2 : x;
    return text(i, bx, y2, bw, bh, { characters: s, charCount: s.length, fontSize: fs, fontWeight: o.b ? 700 : 400, align: al, growType: o.g ?? (o.bw ? "fixed" : "auto-width"), textBounds: { x: ix, y: y2, width: w, height: h }, ...F(o.c ?? "#1b1d22") });
  };
  const wrapT = (i, x, y2, w, lines, fs, c = "#555b66") => {
    const h = Math.round(lines * fs * 1.4);
    return text(i, x, y2, w, h, { characters: "Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor".slice(0, Math.floor(w / fs / 0.54) * lines - 6), charCount: 60, fontSize: fs, lineHeight: 1.4, align: "left", growType: "auto-height", textBounds: { x, y: y2, width: w - 8, height: h }, ...F(c) });
  };
  const flat = r() < 0.6;
  const wrap = (list, b, kids) => {
    if (flat) list.push(b, ...kids);
    else list.push({ ...board(b.id, b.x, b.y, b.width, b.height, kids), fills: b.fills, strokes: b.strokes ?? [], borderRadius: b.borderRadius, name: b.name });
  };
  const P = {
    table(L, x, y2, w) {
      const rows = pick([4, 5]), rh = pick([40, 48]), cols = [0, 0.36, 0.6, 1], bx = rect(id("tab"), x + j(0.3, 8), y2, w, rh * (rows + 1), { ...F("#ffffff"), strokes: [{ color: "#dfe2e8", width: 1 }], borderRadius: 8 });
      const ks = [rect(id("th"), bx.x, y2, w, rh, { ...F("#f1f3f7") })];
      for (let i = 0; i <= rows; i++) {
        const yy = y2 + i * rh;
        ["Customer", "Status", "Date", "Total"].forEach((s, c) => {
          const t = i ? [["Ada Byron", "Alan Kay", "Grace H", "Linus T", "Ken T"][i - 1], "Paid", "12 Mar", "$" + i * 135][c] : s;
          const fx = c === 3 ? bx.x + w - 16 : bx.x + 16 + cols[c] * (w - 32);
          if (c === 1 && i) {
            const pw = 52;
            const p = rect(id("pill"), fx + j(0.1, 4), yy + rh / 2 - 11 + j(0.15, 3), pw, 22, { ...F("#d9f4e4"), borderRadius: 11, name: "Badge" });
            ks.push(p, TX(id("pt"), p.x + pw / 2 + j(0.1, 3), p.y + 3 + j(0.2, 3), t, 11, { al: "center", c: "#14603a" }));
          } else ks.push(TX(id("tx"), fx + j(0.12, 5), yy + rh / 2 - 9 + j(0.15, 4), t, 13, { al: c === 3 ? "right" : "left", b: !i, bw: c === 3 ? 80 : void 0 }));
        });
        if (i) ks.push(rect(id("ln"), bx.x, yy, w, 1, F("#dfe2e8")));
      }
      wrap(L, bx, ks);
      return y2 + rh * (rows + 1);
    },
    form(L, x, y2, w) {
      for (let i = 0; i < pick([2, 3]); i++) {
        const fx = x + j(0.25, 8);
        L.push(TX(id("lab"), fx + j(0.1, 3), y2, ["Full name", "Email address", "Company"][i], 13, { b: 1 }));
        const h = pick([40, 44]);
        const f = rect(id("fld"), fx, y2 + 22 + j(0.15, 3), w, h, { ...F("#ffffff"), strokes: [{ color: "#b9bfca", width: 1 }], borderRadius: 6, name: "Input" });
        const ks = [TX(id("ph"), f.x + 12 + j(0.15, 4), f.y + h / 2 - 9 + j(0.25, 4), "Type here", 14, { c: "#6b7280" })];
        if (r() < 0.5) ks.push(ellipse(id("fi"), f.x + w - 12 - 16 + j(0.1, 3), f.y + h / 2 - 8 + j(0.15, 3), 16, 16, F("#8891a0")));
        wrap(L, f, ks);
        L.push(TX(id("hlp"), fx + j(0.2, 4), y2 + 22 + h + 6, "We never share it", 12, { c: "#6b7280" }));
        y2 += 22 + h + 40;
      }
      const b = rect(id("btn"), x, y2, 120, pick([32, 36, 44]), { ...F("#1d4ed8"), borderRadius: 6, name: "Button" });
      wrap(L, b, [TX(id("bt"), x + 60 + j(0.2, 4), y2 + b.height / 2 - 9 + j(0.3, 5), "Save", 14, { al: "center", c: "#ffffff" })]);
      const b2 = rect(id("btn"), x + 132, y2 + j(0.15, 3), 96, b.height, { ...F("#e6e9ef"), borderRadius: 6, name: "Button" });
      wrap(L, b2, [TX(id("bt"), x + 132 + 48, b2.y + b.height / 2 - 9 + j(0.3, 5), "Cancel", 14, { al: "center" })]);
      return y2 + b.height;
    },
    pricing(L, x, y2, w) {
      const c = desk ? 3 : 2, g = 16, cw = (w - g * (c - 1)) / c, h = 300;
      for (let i = 0; i < c; i++) {
        const b = rect(id("pc"), x + i * (cw + g) + j(0.25, 7), y2 + j(0.2, 5), cw, h, { ...F(i === 1 ? "#1e2a4a" : "#f5f6fa"), borderRadius: 12 });
        const col = i === 1 ? "#ffffff" : "#1b1d22", mx = b.x + cw / 2;
        const ks = [TX(id("pn"), mx + j(0.15, 4), b.y + 24, ["Basic", "Team", "Scale"][i], 16, { al: "center", c: col, b: 1 }), TX(id("pp"), mx + j(0.15, 4), b.y + 54, ["$9", "$29", "$99"][i], 32, { al: "center", c: col })];
        for (let q2 = 0; q2 < 3; q2++) {
          const yy = b.y + 116 + q2 * 28;
          ks.push(ellipse(id("ck"), b.x + 20 + j(0.1, 3), yy + 1 + j(0.1, 3), 14, 14, F("#2fae6b")), TX(id("ft"), b.x + 42 + j(0.1, 4), yy, ["Support", "Storage", "Reports"][q2], 13, { c: col }));
        }
        const bh = pick([36, 40]);
        const q = rect(id("btn"), b.x + 20, b.y + h - 20 - bh, cw - 40, bh, { ...F("#3b6ef5"), borderRadius: 8, name: "Button" });
        ks.push(q, TX(id("bt"), q.x + q.width / 2 + j(0.15, 4), q.y + bh / 2 - 9 + j(0.3, 4), "Choose", 14, { al: "center", c: "#ffffff" }));
        if (i === 1) ks.push(rect(id("rib"), b.x + cw / 2 - 32, b.y - 10, 64, 20, { ...F("#f59e0b"), borderRadius: 10, name: "Tag" }));
        if (flat) L.push(b, ...ks);
        else wrap(L, b, ks);
      }
      return y2 + h;
    },
    chart(L, x, y2, w) {
      const h = 220, b = rect(id("ch"), x + j(0.3, 8), y2, w, h, { ...F("#f7f8fb"), borderRadius: 12 });
      const ks = [TX(id("ct"), b.x + 16 + j(0.2, 4), b.y + 16, "Revenue", 16, { b: 1 })];
      const c = 6, ax = b.x + 48, step = (w - 64) / c;
      for (let i = 0; i < 4; i++) ks.push(TX(id("yl"), b.x + 40, b.y + 50 + i * 38 - 7 + j(0.08, 3), `${(4 - i) * 10}k`, 10, { al: "right", c: "#6b7280" }), rect(id("gl"), ax, b.y + 50 + i * 38, w - 64, 1, F("#e1e4ea")));
      for (let i = 0; i < c; i++) {
        const bh = 30 + Math.floor(r() * 90);
        ks.push(rect(id("bar"), ax + i * step + step / 2 - 10 + j(0.1, 4), b.y + 184 - bh, 20, bh, F("#5b7cfa")), TX(id("xl"), ax + i * step + step / 2 + j(0.08, 3), b.y + 192, "JFMAMJ"[i] + "an", 10, { al: "center", c: "#6b7280" }));
      }
      wrap(L, b, ks);
      return y2 + h;
    },
    avatars(L, x, y2, w) {
      const c = 5;
      for (let i = 0; i < c; i++) L.push(ellipse(id("av"), x + i * 24 + j(0.1, 4), y2 + j(0.1, 3), 36, 36, { ...F(["#ef8354", "#4f5d75", "#2d9cdb", "#9b51e0", "#27ae60"][i]), strokes: [{ color: "#ffffff", width: 2 }] }));
      L.push(TX(id("at"), x + 5 * 24 + 24, y2 + 10 + j(0.3, 4), "+12 people", 13));
      const bell = rect(id("bell"), x + w - 36, y2 + j(0.2, 3), 36, 36, { ...F("#eceff5"), borderRadius: 8 });
      L.push(bell, ellipse(id("dot"), bell.x + 28, bell.y - 4, 12, 12, F("#e11d48")));
      return y2 + 36;
    },
    text(L, x, y2, w) {
      const ww = Math.min(w, 480);
      L.push(TX(id("hd"), x + j(0.2, 5), y2, "About this team", 20, { b: 1 }), wrapT(id("p"), x + j(0.25, 6), y2 + 34, ww, 2, 14), wrapT(id("p"), x + j(0.25, 6), y2 + 34 + 48, ww, 3, 14));
      return y2 + 34 + 48 + 60;
    },
    flexrow(L, x, y2, w) {
      const h = 64, pad = pick([12, 16]), g = pick([8, 12]);
      const bx = x + j(0.3, 8);
      const k2 = [ellipse(id("fa"), bx + pad, y2 + 14, 36, 36, F("#7c5cff")), TX(id("fn"), bx + pad + 36 + g, y2 + 23, "Maria Lopez", 14), rect(id("fb"), bx + pad + 36 + g + 83.2 + g, y2 + 18, 64, 28, { ...F("#dbe4ff"), borderRadius: 6, name: "Tag" })];
      L.push(board(id("fx"), bx, y2, w, h, k2, { ...F("#f5f6fa"), borderRadius: 10, layout: "flex", dir: "row", alignItems: "center", justifyContent: "start", rowGap: 0, columnGap: g, paddingTop: 0, paddingBottom: 0, paddingLeft: pad, paddingRight: pad }));
      return y2 + h;
    },
    grid(L, x, y2, w) {
      const c = desk ? 4 : 2, g = pick([12, 16]), cw = (w - g * (c - 1)) / c;
      const ks = [];
      for (let i = 0; i < c; i++) {
        const gx = x + i * (cw + g);
        ks.push(board(id("gc"), gx, y2, cw, 88, [TX(id("gl"), gx + 14 + j(0.2, 4), y2 + 14, "Orders", 12, { c: "#5b6270" }), TX(id("gv"), gx + 14 + j(0.2, 4), y2 + 38 + j(0.1, 3), "1,284", 24, { b: 1 }), rect(id("gt"), gx + cw - 14 - 20 + j(0.1, 3), y2 + 14, 20, 20, { ...F("#2fae6b"), borderRadius: 4 })], { ...F("#f5f6fa"), borderRadius: 10 }));
      }
      L.push(board(id("gr"), x, y2, w, 88, ks, { fills: [], opaque: false, layout: "grid", rowGap: g, columnGap: g, paddingTop: 0, paddingBottom: 0, paddingLeft: 0, paddingRight: 0 }));
      return y2 + 88;
    },
    misc(L, x, y2, w) {
      const b = rect(id("mc"), x + j(0.4, 8), y2, w, 120, { ...F("#eef1f8"), borderRadius: 12 });
      const ks = [rect(id("im"), b.x + 12 + j(0.1, 3), y2 + 12, 96, 96, { ...F("#c7a66b"), borderRadius: 8 }), TX(id("mt"), b.x + 124 + j(0.2, 5), y2 + 20, "Weekend trip", 16, { b: 1 }), wrapT(id("mp"), b.x + 124 + j(0.2, 5), y2 + 46, Math.min(w - 148, 360), 2, 13), rect(id("rot"), b.x + w - 44, y2 + 16, 24, 24, { ...F("#f2643d"), rotation: 45 }), rect(id("hid"), b.x + 20, y2 + 70, 200, 80, { ...F("#000000"), hidden: true })];
      wrap(L, b, ks);
      return y2 + 120;
    },
    list(L, x, y2, w) {
      const c = pick([3, 4]), h = pick([52, 60]);
      const g = pick([8, 12]);
      for (let i = 0; i < c; i++) {
        const jj = j(0.3, 9);
        const b = rect(id("li"), x + jj, y2, w - 2 * jj * (r() < 0.6 ? 1 : 0), h, { ...F("#f5f6fa"), borderRadius: 10 });
        wrap(L, b, [rect(id("ic"), b.x + 12 + j(0.1, 3), y2 + h / 2 - 14 + j(0.15, 3), 28, 28, { ...F("#8fa3ff"), borderRadius: 6 }), TX(id("lt"), b.x + 52 + j(0.15, 4), y2 + h / 2 - 9 + j(0.2, 4), ["Groceries", "Electricity", "Rent", "Gym"][i], 14), rect(id("pb"), b.x + w * 0.45, y2 + h / 2 - 3, b.width - w * 0.45 - 90, 6, { ...F("#5b7cfa"), borderRadius: 3 }), TX(id("lp"), b.x + b.width - 16 + j(0.1, 4), y2 + h / 2 - 9, "-$40.00", 14, { al: "right", bw: 70 })]);
        y2 += h + g;
      }
      return y2 - g;
    }
  };
  let x0 = 20, w0 = W - 40, y = 24;
  if (desk) {
    top.push(rect(id("side"), 0, 0, 220, H, F("#172033")), TX(id("logo"), 24, 28, "Northwind", 18, { c: "#ffffff", b: 1 }));
    ["Home", "Orders", "Clients", "Reports", "Setup"].forEach((s, i) => {
      const yy = 84 + i * 44;
      if (i === 1) top.push(rect(id("act"), 12, yy - 6, 196, 36, { ...F("#2b3a5e"), borderRadius: 8 }));
      top.push(rect(id("si"), 24 + j(0.15, 3), yy + 2 + j(0.15, 3), 20, 20, { ...F("#9fb0d8"), borderRadius: 4 }), TX(id("sl"), 56 + j(0.15, 4), yy + 3 + j(0.1, 3), s, 14, { c: "#dfe6f7" }));
    });
    x0 = 252;
    w0 = W - 252 - 32;
    y = 28;
  }
  top.push(TX(id("ttl"), x0 + j(0.15, 5), y, "Overview", 28, { b: 1 }));
  if (desk) {
    const b = rect(id("btn"), x0 + w0 - 120, y, 120, 36, { ...F("#1d4ed8"), borderRadius: 6, name: "Button" });
    wrap(top, b, [TX(id("bt"), b.x + 60 + j(0.2, 4), y + 9 + j(0.3, 4), "New order", 13, { al: "center", c: "#ffffff" })]);
  }
  y += 60;
  const names = Object.keys(P);
  for (let q = 0; q < 4; q++) {
    const p = pick(names);
    const L = [];
    const e = P[p](L, x0, y, w0);
    if (e > H - 24) {
      break;
    }
    top.push(...L);
    y = e + pick([20, 24, 28]);
  }
  if (r() < 0.25 && dialogs) {
    const dw = desk ? 440 : 330, dx = (W - dw) / 2 + j(0.4, 8), dy = H / 2 - 100;
    top.push(rect("dim", 0, 0, W, H, F("#000000", 0.5)));
    const b = rect("dlg", dx, dy, dw, 200, { ...F("#ffffff"), borderRadius: 14 });
    const h = pick([32, 36, 40]);
    const ok = rect("ok", dx + dw - 24 - 96, dy + 200 - 24 - h, 96, h, { ...F("#d92d20"), borderRadius: 8, name: "Button" }), no = rect("no", ok.x - 12 - 96, ok.y, 96, h, { ...F("#e6e9ef"), borderRadius: 8, name: "Button" });
    const ks = [TX("dt", dx + 24 + j(0.2, 5), dy + 24, "Delete order?", 18, { b: 1 }), wrapT("dp", dx + 24 + j(0.2, 5), dy + 56, dw - 48, 2, 14), no, TX("not", no.x + 48 + j(0.1, 3), no.y + h / 2 - 9 + j(0.3, 4), "Cancel", 14, { al: "center" }), ok, TX("okt", ok.x + 48 + j(0.1, 3), ok.y + h / 2 - 9 + j(0.3, 4), "Delete", 14, { al: "center", c: "#ffffff" }), rect("x", dx + dw - 20 - 20, dy + 20, 20, 20, { ...F("#8891a0"), borderRadius: 4 })];
    wrap(top, b, ks);
  }
  return { W, H, tree: page([board("S", 0, 0, W, H, top, F("#ffffff"))]) };
}

const ink = (n) => n.type === "text" && n.textBounds ? n.textBounds : n;
const L = { x: [(b) => b.x, (b) => b.x + b.width / 2, (b) => b.x + b.width], y: [(b) => b.y, (b) => b.y + b.height / 2, (b) => b.y + b.height] };
const meet = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
const inside = (a, b) => a.x >= b.x - 0.5 && a.y >= b.y - 0.5 && a.x + a.width <= b.x + b.width + 0.5 && a.y + a.height <= b.y + b.height + 0.5;
/** What is worse on `a`, the tree after a change of `d`, measured against `c`, the screen as it was meant. */
export function judge(c, d, a) {
  const [C, J, E] = [c.tree, d.tree, a].map(indexTree);
  const ids = [...C.keys()].filter((i) => i !== "page" && i !== "S" && !C.get(i).node.hidden);
  const pr = [];
  const b = (m, i) => ink(m.get(i).node);
  const moved = new Set(ids.filter((i) => ["x", "y", "width", "height"].some((k) => Math.abs(b(J, i)[k] - b(E, i)[k]) > 0.5) || J.get(i).node.fontSize !== E.get(i).node.fontSize));
  for (let i = 0; i < ids.length; i++) for (let k = i + 1; k < ids.length; k++) {
    const [u, v] = [ids[i], ids[k]];
    if (!moved.has(u) && !moved.has(v)) continue;
    const [cu, cv, ju, jv, eu, ev] = [b(C, u), b(C, v), b(J, u), b(J, v), b(E, u), b(E, v)];
    const gap = Math.max(0, cu.x - cv.x - cv.width, cv.x - cu.x - cu.width, cu.y - cv.y - cv.height, cv.y - cu.y - cu.height);
    const hold = inside(cu, cv) || inside(cv, cu);
    if (!meet(ju, jv) && meet(eu, ev)) pr.push(["overlap", u + "/" + v, 99]);
    if (inside(ju, jv) && !inside(eu, ev)) pr.push(["left surface", u + "/" + v, 50]);
    if (inside(jv, ju) && !inside(ev, eu)) pr.push(["left surface", v + "/" + u, 50]);
    if (hold) {
      const [q, o] = inside(cu, cv) ? ["u", "v"] : ["v", "u"];
      const g = (m) => {
        const Q = b(m, q === "u" ? u : v), O = b(m, o === "u" ? u : v);
        return [Q.x - O.x, O.x + O.width - Q.x - Q.width, Q.y - O.y, O.y + O.height - Q.y - Q.height, Q.x + Q.width / 2 - (O.x + O.width / 2), Q.y + Q.height / 2 - (O.y + O.height / 2)];
      };
      const [gc, gj, ge] = [g(C), g(J), g(E)];
      for (const [x, y, z, nm] of [[0, 1, 4, "x"], [2, 3, 5, "y"]]) {
        const near = Math.abs(gc[x] - gc[y]) <= 1 ? z : gc[x] <= gc[y] ? x : y;
        if (Math.abs(gc[near]) > 60) continue;
        const was = Math.abs(gj[near] - gc[near]), now = Math.abs(ge[near] - gc[near]);
        if (now > was + 3) pr.push(["inset " + nm, q === "u" ? u + " on " + v : v + " on " + u, now - was]);
      }
    } else if (gap <= 40) for (const ax of ["x", "y"]) {
      const ls = L[ax].filter((f) => Math.abs(f(cu) - f(cv)) <= 0.5);
      if (!ls.length) continue;
      const er = (x, y) => Math.min(...ls.map((f) => Math.abs(f(x) - f(y))));
      if (er(eu, ev) > er(ju, jv) + 3) pr.push(["line " + ax, u + "/" + v, er(eu, ev) - er(ju, jv)]);
    }
    const cn = C.get(u).node, cw = C.get(v).node;
    if (cn.type === cw.type && cn.type !== "text" && Math.abs(cn.width - cw.width) < 0.5 && Math.abs(cn.height - cw.height) < 0.5) {
      const df = (m) => Math.max(Math.abs(m.get(u).node.width - m.get(v).node.width), Math.abs(m.get(u).node.height - m.get(v).node.height));
      if (df(E) > df(J) + 2 && gap < 100) pr.push(["unlike", u + "/" + v, df(E)]);
    }
    if (cn.type === "text" && cw.type === "text" && cn.fontSize === cw.fontSize && cn.fontWeight === cw.fontWeight && gap < 60 && u.replace(/\d+/, "") === v.replace(/\d+/, "") && E.get(u).node.fontSize !== E.get(v).node.fontSize) pr.push(["font unlike", u + "/" + v, 20]);
  }
  for (const i of moved) {
    const e = b(E, i), q = b(J, i);
    if ((e.x < -0.5 || e.x + e.width > d.W + 0.5 || e.y + e.height > d.H + 0.5) && !(q.x < -0.5 || q.x + q.width > d.W + 0.5 || q.y + q.height > d.H + 0.5)) pr.push(["off screen", i, 99]);
  }
  return pr;
}
