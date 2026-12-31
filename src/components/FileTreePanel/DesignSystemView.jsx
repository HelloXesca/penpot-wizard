// SRS-25 FR-1.3, FR-1.5: the design system view of the Diagnosis panel. In this part it names the home and
// changes it; the report comes with the audit.
import { useEffect, useId, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { $dsHome, $dsHomeMarks, readHome } from '@/stores/dsHomeStore';
import { homeText, HOME_TEXTS, isDefaultPlace } from '@/utils/dsHome';
import HomePicker from './HomePicker';
import panel from './FileTreePanel.module.css';
import styles from './DesignSystemView.module.css';

/** While the view is open, a change is read at most this often. */
export const REREAD_MS = 1000;

// the second call reads again when something changed while the first one ran
const refresh = () => readHome().then(() => readHome());

export default function DesignSystemView() {
  const { status, home, notice } = useStore($dsHome);
  const [picking, setPicking] = useState(false);
  const change = useRef(null);
  const heading = useId();

  useEffect(() => { readHome(); }, []);
  const marks = useStore($dsHomeMarks);
  const seen = useRef(marks);
  const timer = useRef(null);
  useEffect(() => {
    if (marks === seen.current) return;
    seen.current = marks;
    timer.current ??= setTimeout(() => {
      timer.current = null;
      refresh();
    }, REREAD_MS);
  }, [marks]);
  useEffect(() => () => clearTimeout(timer.current), []);
  // another file was opened while the view is shown
  useEffect(() => {
    if (status !== 'idle') return;
    setPicking(false);
    readHome();
  }, [status]);

  const close = () => {
    setPicking(false);
    change.current?.focus();
  };
  const failed = status === 'error';

  return (
    <section className={styles.view} aria-labelledby={heading}>
      <h3 id={heading} className={styles.heading}>Design system</h3>
      <div role="status">
        {failed && <p>Could not read the design system.</p>}
        {!failed && !home && <p>Reading…</p>}
        {!failed && home && (
          <>
            <p>{homeText(home)}</p>
            {!home.exists && <p>{HOME_TEXTS.missing}</p>}
            {home.reason === 'structure' && !isDefaultPlace(home) && <p>{HOME_TEXTS.notDefault}</p>}
          </>
        )}
        {notice && <p>{notice}</p>}
      </div>
      {failed && (
        <button type="button" className={panel.textBtn} onClick={() => readHome({ force: true })}>Try again</button>
      )}
      {!failed && home && (
        <button
          ref={change}
          type="button"
          className={panel.textBtn}
          aria-expanded={picking}
          onClick={() => setPicking(true)}
        >
          {HOME_TEXTS.change}
        </button>
      )}
      {picking && !failed && home && <HomePicker onClose={close} />}
    </section>
  );
}
