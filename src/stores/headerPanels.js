// SRS-19 FR-2.3, D-4: at most one of the header panels (settings, history, file hierarchy) is open.
// Each panel store registers its close function; opening one closes the others. No imports from the
// panel stores, so there are no cycles.
const closers = new Map();

export function registerHeaderPanel(name, close) {
  closers.set(name, close);
}

export function closeOtherHeaderPanels(name) {
  for (const [other, close] of closers) if (other !== name) close();
}
