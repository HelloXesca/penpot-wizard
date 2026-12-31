// SRS-25 FR-1.3: the list of Change home, with the default place on top. Nothing is written before the button.
import { useEffect, useId, useRef, useState } from 'react';
import { $dsHome, chooseHome } from '@/stores/dsHomeStore';
import { homeChoices, isDefaultPlace, parseStored, storedOf } from '@/utils/dsHome';
import panel from './FileTreePanel.module.css';
import styles from './DesignSystemView.module.css';

/** The most rows of the list; the rest is counted, not shown. */
const MAX_ROWS = 100;

/** The row of the home that counts now, when one row names it; else the default place. */
function currentRow(choices, { home, session, stored }) {
  // the default place is stored as "default", also when it is chosen again (FR-1.5)
  if (parseStored(session ?? stored) === 'default' || home.reason === 'default' || !home.exists) return 0;
  if (home.reason === 'structure' && isDefaultPlace(home)) return 0;
  if (home.places.length !== 1) return 0;
  const [{ pageId, boardId }] = home.places;
  const value = storedOf({ pageId, boardId });
  return Math.max(0, choices.findIndex((c) => c.choice !== 'default' && storedOf(c.choice) === value));
}

export default function HomePicker({ onClose }) {
  // the list is the one of the moment it was opened, so a read in the background moves no row
  const [{ choices, left, first }] = useState(() => {
    const state = $dsHome.get();
    const all = homeChoices(state.pages, state.units);
    const current = currentRow(all, state);
    const list = all.slice(0, MAX_ROWS);
    // the row of the current home is never among the ones left out
    if (current >= MAX_ROWS) list[MAX_ROWS - 1] = all[current];
    return { choices: list, left: all.length - list.length, first: Math.min(current, MAX_ROWS - 1) };
  });
  const [picked, setPicked] = useState(first);
  const [saving, setSaving] = useState(null); // null, 'reading' (can be cancelled) or 'sent'
  const cancelled = useRef(false);
  const heading = useRef(null);
  const id = useId();
  useEffect(() => heading.current?.focus(), []);

  const cancel = () => {
    if (saving === 'sent') return;
    cancelled.current = true;
    onClose();
  };
  const use = async () => {
    setSaving('reading');
    await chooseHome(choices[picked].choice, { cancelled: () => cancelled.current, onSend: () => setSaving('sent') });
    if (!cancelled.current) onClose();
  };
  const onKeyDown = (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    cancel();
  };

  return (
    <div role="region" aria-labelledby={id} className={styles.picker} onKeyDown={onKeyDown}>
      <h4 id={id} ref={heading} tabIndex={-1} className={styles.heading}>Choose the home</h4>
      <div role="radiogroup" aria-labelledby={id} className={styles.choices}>
        {choices.map((c, i) => (
          <label key={c.label + i} className={styles.choice}>
            <input type="radio" name={id} checked={picked === i} onChange={() => setPicked(i)} />
            <span>{c.label}</span>
          </label>
        ))}
      </div>
      {left > 0 && <p>{left} more places are not shown.</p>}
      <div className={styles.actions}>
        <button type="button" className={panel.textBtn} disabled={!!saving} onClick={use}>{saving ? 'Saving…' : 'Use this place'}</button>
        <button type="button" className={panel.textBtn} disabled={saving === 'sent'} onClick={cancel}>Cancel</button>
      </div>
    </div>
  );
}
