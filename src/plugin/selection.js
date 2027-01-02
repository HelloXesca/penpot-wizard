// SRS-12 FR-1: the selection in Penpot, sent to the panel with names, types and a sequence number.
// The panel ignores a selection message whose seq is not newer than the one it shows (FR-2.2),
// so a late GET_SELECTION reply cannot replace a newer selection (Quint guard G_SEQ).

export const SELECTION_MAX_SHAPES = 50;
export const SELECTION_GROUP_MS = 50;

/** The kind of object, for the chip's icon and the agent's block. */
export function shapeKind(shape) {
  let copy = false;
  try {
    copy = typeof shape?.isComponentInstance === 'function'
      && shape.isComponentInstance()
      && !(typeof shape.isComponentMainInstance === 'function' && shape.isComponentMainInstance());
  } catch {
    copy = false;
  }
  if (copy) return 'component copy';
  if (shape?.type === 'boolean') return 'boolean';
  if (shape?.type === 'svg-raw') return 'svg';
  return shape?.type || 'shape';
}

/** SRS-44 FR-1.1: the layers directly in a board that lies on the page; undefined when none, or they cannot be read. */
function layersIn(shape, page) {
  try {
    return (shape.type === 'board' && shape.parent?.id === page.root.id && shape.children.length) || undefined;
  } catch {
    return undefined;
  }
}

/**
 * @param {object} deps
 * @param {() => object} deps.getPenpot
 * @param {(message: object) => void} deps.send - posts a message to the panel
 * @param {Function} [deps.setTimer]
 * @param {Function} [deps.clearTimer]
 */
export function createSelectionPublisher({ getPenpot, send, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let seq = 0;
  let lastKey = null;
  let timer = null;

  const read = () => {
    const pp = getPenpot();
    const list = Array.from(pp?.selection ?? []).filter((s) => s && s.id);
    const page = pp?.currentPage;
    return {
      pageId: page?.id ?? null,
      pageName: page?.name ?? '',
      total: list.length,
      shapes: list.slice(0, SELECTION_MAX_SHAPES).map((s) => ({
        id: s.id,
        name: String(s.name ?? ''),
        type: shapeKind(s),
        layers: layersIn(s, page),
      })),
    };
  };

  const keyOf = (sel) => `${sel.pageId}|${sel.total}|${sel.shapes.map((s) => `${s.id}:${s.name}:${s.layers}`).join(',')}`;

  // FR-1.3: seq goes up by one each time the plugin sends a selection that differs from the last.
  const publish = () => {
    timer = null;
    const sel = read();
    const key = keyOf(sel);
    if (key === lastKey) return;
    lastKey = key;
    seq += 1;
    send({ seq, ...sel });
  };

  // The first snapshot of the plugin counts as seq 0 (nothing was sent before).
  lastKey = keyOf(read());

  return {
    /** FR-1.4: events within SELECTION_GROUP_MS are sent once, with the last selection. */
    onSelectionChange() {
      if (timer !== null) clearTimer(timer);
      timer = setTimer(publish, SELECTION_GROUP_MS);
    },
    /** FR-7.3: after a page change, send the selection if Penpot did not report it. */
    onPageChange() {
      if (timer !== null) clearTimer(timer);
      timer = setTimer(publish, SELECTION_GROUP_MS);
    },
    /** FR-1.2: GET_SELECTION; the current selection with the current seq. */
    snapshot() {
      const sel = read();
      const key = keyOf(sel);
      if (key !== lastKey) {
        // The selection changed and its event is still waiting: send it now.
        if (timer !== null) { clearTimer(timer); timer = null; }
        lastKey = key;
        seq += 1;
        send({ seq, ...sel });
      }
      return { seq, ...sel };
    },
    getSeq: () => seq,
  };
}
