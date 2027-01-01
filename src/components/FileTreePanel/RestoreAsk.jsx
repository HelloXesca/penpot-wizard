// SRS-25 FR-5.9, SRS-36 FR-3.4: going back to the version from before a move; the question comes first, and with
// `again` it is asked twice.
import { useEffect, useId, useRef, useState } from 'react';
import { MOVE_TEXTS as T } from '@/assets/moveTexts';
import panel from './FileTreePanel.module.css';
import styles from './DesignSystemView.module.css';

export default function RestoreAsk({ label, again, onRestore, next, busy, className = panel.textBtn }) {
  const [asking, setAsking] = useState(0); // which question is on screen
  const opener = useRef(null);
  const no = useRef(null);
  const id = useId();
  useEffect(() => { if (asking) no.current.focus(); }, [asking]);
  const cancel = () => {
    setAsking(0);
    requestAnimationFrame(() => opener.current?.focus());
  };
  const yes = async (e) => {
    if (e.detail > 1) return; // the second click of a double click answers nothing
    if (again && asking === 1) {
      setAsking(2);
      return;
    }
    setAsking(0);
    await onRestore();
    next()?.focus();
  };
  const onKeyDown = (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    cancel();
  };
  if (!asking) {
    return (
      <button ref={opener} type="button" className={className} aria-disabled={busy} onClick={() => { if (!busy) setAsking(1); }}>{label}</button>
    );
  }
  return (
    <div role="group" aria-labelledby={id} className={styles.actions} onKeyDown={onKeyDown}>
      <p id={id}>{asking === 2 ? again : T.restoreQuestion}</p>
      <button type="button" className={panel.textBtn} onClick={yes}>{label}</button>
      <button ref={no} type="button" className={panel.textBtn} onClick={cancel}>{T.cancel}</button>
    </div>
  );
}
