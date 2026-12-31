// SRS-25 FR-5.1, FR-5.4, NFR-2: the plan as a dialog. Only its button approves; Escape cancels.
import { useEffect, useId, useRef } from 'react';
import { useStore } from '@nanostores/react';
import { $dsMove, approve, cancelPlan, startRun, toggleUnit } from '@/stores/dsMoveStore';
import { $dsHome } from '@/stores/dsHomeStore';
import { planLines } from '@/utils/dsMove';
import { MOVE_TEXTS as T } from '@/assets/moveTexts';
import { planOpener } from './planTheMove';
import panel from './FileTreePanel.module.css';
import styles from './MovePlan.module.css';

function Dialog({ onChooseAnother, fallback }) {
  const { plan, state, notice, progress } = useStore($dsMove);
  const { openPageId } = useStore($dsHome);
  const box = useRef(null);
  const heading = useRef(null);
  const id = useId();
  const text = planLines(plan, openPageId);
  const count = plan.units.filter((u) => u.on).length;
  const saving = state === 'approved';
  const blocked = saving || !plan.readOk || !count;

  useEffect(() => { heading.current.focus(); }, []);

  const cancel = () => {
    cancelPlan();
    const to = planOpener();
    (to?.isConnected ? to : fallback.current)?.focus();
  };
  const move = () => {
    if (blocked) return;
    approve();
    startRun();
  };
  // the focus stays in the dialog
  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
    if (e.key !== 'Tab') return;
    const all = [...box.current.querySelectorAll('input:not(:disabled), button:not(:disabled)')];
    const [first, last] = [all[0], all[all.length - 1]];
    const out = e.shiftKey ? [first, heading.current].includes(document.activeElement) : document.activeElement === last;
    if (!out) return;
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  };

  return (
    <div ref={box} role="dialog" aria-modal="true" aria-labelledby={id} className={styles.dialog} onKeyDown={onKeyDown}>
      <h3 id={id} ref={heading} tabIndex={-1}>{text.title}</h3>
      <p>{text.home}</p>
      {[...text.created, ...text.opens].map((line) => <p key={line}>{line}</p>)}
      <ul className={styles.list}>
        {text.units.map((u) => (
          <li key={u.id}>
            <label className={styles.unit}>
              <input type="checkbox" checked={u.on} aria-disabled={saving} aria-describedby={`${id}${u.id}`} onChange={() => { if (!saving) toggleUnit(u.id); }} />
              <span>{u.name}</span>
            </label>
            <div id={`${id}${u.id}`} className={styles.lines}>
              {u.lines.map((line) => <p key={line}>{line}</p>)}
            </div>
          </li>
        ))}
      </ul>
      {text.left.length > 0 && (
        <>
          <h4>{T.leftTitle}</h4>
          <ul className={styles.list}>
            {text.left.map((u) => <li key={u.id}>{u.name}: {u.reason}</li>)}
          </ul>
        </>
      )}
      {text.footer.map((line) => <p key={line}>{line}</p>)}
      <div role="status">{saving && <p>{progress ? T.reading(progress.index, progress.of) : T.saving}</p>}</div>
      {notice && <p role="alert">{notice.text}</p>}
      <div className={styles.actions}>
        <button type="button" className={panel.textBtn} aria-disabled={blocked} onClick={move}>{text.button}</button>
        <button type="button" className={panel.textBtn} aria-disabled={saving} onClick={() => { if (!saving) { cancelPlan(); onChooseAnother(); } }}>{T.chooseAnother}</button>
        <button type="button" className={panel.textBtn} onClick={cancel}>{T.cancel}</button>
      </div>
    </div>
  );
}

export default function MovePlan(props) {
  const { plan, state } = useStore($dsMove);
  const shown = (state === 'planned' || state === 'approved') && !plan.quiet && !plan.later && plan.units.length + plan.left.length > 0;
  return shown ? <Dialog {...props} /> : null;
}
