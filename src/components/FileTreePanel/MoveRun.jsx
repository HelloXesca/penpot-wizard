// SRS-25 FR-5.8 to FR-5.10, FR-5.15: where a run stands. Progress and results are said politely, a failure at once.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { $dsMove, restoreVersion, stopRun } from '@/stores/dsMoveStore';
import { canContinue, resultText } from '@/utils/dsMove';
import { MOVE_TEXTS as T } from '@/assets/moveTexts';
import { planTheMove } from './planTheMove';
import RestoreAsk from './RestoreAsk';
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

export default function MoveRun({ fallback }) {
  const move = useStore($dsMove);
  const { state, run, plan, progress, notice, version } = move;
  const root = useRef(null);
  const [next] = useState(() => () => (root.current?.textContent ? root.current : fallback.current));
  const running = state === 'running';
  const reading = state === 'reading';
  const ended = ENDED.includes(state);
  const result = ended || (state === 'planned' && !plan.quiet) ? resultText(move) : null;
  // the notice of a lock is MoveNotice's
  const failure = ['read', 'refused', 'restore'].includes(notice?.kind) && state !== 'planned' && state !== 'approved' ? notice.text : null;
  const note = ['rollback', 'kept', 'unchecked', 'restored'].includes(notice?.kind) ? notice.text : null;
  const again = (label) => <button type="button" className={panel.textBtn} onClick={(e) => planTheMove(e.currentTarget)}>{label}</button>;
  // the regions stay, so that what they get is said; while empty they take no room
  const idle = !reading && !running && !result && !failure && !note;
  // SRS-36 FR-3: while the question is on screen, it holds the one Continue and the one way back
  const asked = notice?.kind === 'interrupted';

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
        {ended && !asked && (state !== 'done' || canContinue(run)) && again(T.continue)}
        {ended && !asked && version && <RestoreAsk label={T.restore} onRestore={restoreVersion} next={next} />}
      </div>
    </div>
  );
}
