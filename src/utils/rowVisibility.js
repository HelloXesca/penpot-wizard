// SRS-21 FR-8.3: which tree rows are on screen. Without IntersectionObserver every rendered row counts.
/** elements: Map<id, Element> in row order. Returns stop(). */
export function observeVisibleRows({ root, elements, onChange }) {
  const IO = globalThis.IntersectionObserver;
  if (!IO) {
    onChange([...elements.keys()]);
    return () => {};
  }
  let stopped = false;
  const inside = new Set();
  const idOf = new Map();
  for (const [id, el] of elements) idOf.set(el, id);
  onChange([]);
  const io = new IO(
    (entries) => {
      if (stopped) return;
      for (const e of entries) {
        const id = idOf.get(e.target);
        if (id === undefined) continue;
        if (e.isIntersecting) inside.add(id);
        else inside.delete(id);
      }
      onChange([...elements.keys()].filter((id) => inside.has(id)));
    },
    { root: root ?? null, rootMargin: '24px 0px', threshold: 0 }
  );
  for (const el of elements.values()) io.observe(el);
  return () => {
    stopped = true;
    io.disconnect();
  };
}
