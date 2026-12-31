// SRS-25 FR-5.8 to FR-5.10, FR-5.15: where a run stands. Progress and results are said politely, a failure at once.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { $dsMove, restoreVersion, stopRun } from '@/stores/dsMoveStore';
import { movable, resultText } from '@/utils/dsMove';
import { MOVE_TEXTS as T } from '@/assets/moveTexts';
import { planTheMove } from './planTheMove';
import panel from './FileTreePanel.module.css';
import styles from './DesignSystemView.module.css';

const ENDED = ['paused', 'done', 'failed'];

/** Takes the focus the dialog had; a focus it has when it goes away goes on to `next`. */
function StopButton({ next }) {
  const button = useRef(null);
  useEffect(() => { if (document.activeElement === document.body) button.current.focus(); }, []);
  useLayoutEffect(() => {
    const own = button.current;
    return () => { if (document.activeElement === own) requestAnimationFrame(() => next()?.focus()); };
  }, [next]);
  return <button ref={button} type="button" className={panel.textBtn} onClick={stopRun}>{T.stop}</button>;
}

/** FR-5.9: the question comes first. */
function Restore({ next }) {
  const [asking, setAsking] = useState(false);
  const opener = useRef(null);
  const no = useRef(null);
  const id = useId();
  useEffect(() => { if (asking) no.current.focus(); }, [asking]);
  const cancel = () => {
    setAsking(false);
    requestAnimationFrame(() => opener.current?.focus());
  };
  const yes = async () => {
    setAsking(false);
    await restoreVersion();
    next()?.focus();
  };
  const onKeyDown = (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    cancel();
  };
  if (!asking) return <button ref={opener} type="button" className={panel.textBtn} onClick={() => setAsking(true)}>{T.restore}</button>;
  return (
    <div role="group" aria-labelledby={id} className={styles.actions} onKeyDown={onKeyDown}>
      <p id={id}>{T.restoreQuestion}</p>
      <button type="button" className={panel.textBtn} onClick={yes}>{T.restore}</button>
      <button ref={no} type="button" className={panel.textBtn} onClick={cancel}>{T.cancel}</button>
    </div>
  );
}

export default function MoveRun({ fallback }) {
  const move = useStore($dsMove);
  const { state, run, plan, progress, notice, version } = move;
  const root = useRef(null);
  const [next] = useState(() => () => (root.current?.textContent ? root.current : fallback.current));
  const running = state === 'running';
  const reading = state === 'reading';
  const ended = ENDED.includes(state);
  const result = ended || (state === 'planned' && !plan.quiet) ? resultText(move) : null;
  // the notice of a record is MoveNotice's
  const failure = ['read', 'refused', 'restore'].includes(notice?.kind) && state !== 'planned' && state !== 'approved' ? notice.text : null;
  const note = ['rollback', 'kept', 'unchecked'].includes(notice?.kind) ? notice.text : null;
  const again = (label) => <button type="button" className={panel.textBtn} onClick={(e) => planTheMove(e.currentTarget)}>{label}</button>;
  // the regions stay, so that what they get is said; while empty they take no room
  const idle = !reading && !running && !result && !failure && !note;

  return (
    <div ref={root} tabIndex={-1} className={idle ? styles.idle : undefined}>
      <div role="status">
        {reading && <p>{progress ? T.reading(progress.index, progress.of) : T.readingStart}</p>}
        {running && progress && <p>{T.moving(progress.index, progress.total, progress.name)}</p>}
        {state !== 'failed' && result && <p>{result}</p>}
        {note && <p>{note}</p>}
      </div>
      <div role="alert">
        {state === 'failed' && <p>{result}</p>}
        {failure && <p>{failure}</p>}
      </div>
      <div className={styles.actions}>
        {(running || reading) && <StopButton next={next} />}
        {notice?.kind === 'read' && again(T.tryAgain)}
        {ended && (state !== 'done' || movable(run)) && again(T.continue)}
        {ended && version && <Restore next={next} />}
      </div>
    </div>
  );
}
