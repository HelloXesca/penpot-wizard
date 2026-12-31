// SRS-25 FR-1.3: the list of Change home, with the default place on top. Nothing is written before the button.
import { useEffect, useId, useRef, useState } from 'react';
import { $dsHome, chooseHome } from '@/stores/dsHomeStore';
import { homeChoices, storedOf } from '@/utils/dsHome';
import panel from './FileTreePanel.module.css';
import styles from './DesignSystemView.module.css';

/** The row of the home that counts now, when one row names it; else the default place. */
function currentRow(choices, home) {
  const [place] = home.places;
  if (home.reason === 'default' || home.places.length !== 1 || !home.exists) return 0;
  const value = storedOf({ pageId: place.pageId, boardId: place.boardId });
  return Math.max(0, choices.findIndex((c) => c.choice !== 'default' && storedOf(c.choice) === value));
}

export default function HomePicker({ onClose }) {
  // the list is the one of the moment it was opened, so a read in the background moves no row
  const [{ choices, first }] = useState(() => {
    const { pages, units, home } = $dsHome.get();
    const list = homeChoices(pages, units);
    return { choices: list, first: currentRow(list, home) };
  });
  const [picked, setPicked] = useState(first);
  const [saving, setSaving] = useState(false);
  const heading = useRef(null);
  const id = useId();
  useEffect(() => heading.current?.focus(), []);

  const use = async () => {
    setSaving(true);
    await chooseHome(choices[picked].choice);
    onClose();
  };
  const onKeyDown = (e) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    onClose();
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
      <div className={styles.actions}>
        <button type="button" className={panel.textBtn} disabled={saving} onClick={use}>Use this place</button>
        <button type="button" className={panel.textBtn} onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}
