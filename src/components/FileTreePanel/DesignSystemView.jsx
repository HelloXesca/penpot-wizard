// SRS-25 FR-1.3, FR-1.5, FR-4.8: the design system view of the Diagnosis panel: the home, and under it the report.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useStore } from '@nanostores/react';
import { $dsHome, $dsHomeMarks, readHome } from '@/stores/dsHomeStore';
import { homeText, HOME_TEXTS, isDefaultPlace } from '@/utils/dsHome';
import { $dsAudit, checkAgain, checkLibrary, checkRest, checkRevision, stopAudit } from '@/stores/dsAuditStore';
import { askDraft } from '@/components/Chat/Footer/askHealth';
import HomePicker from './HomePicker';
import HealthReport from './HealthReport';
import MoveNotice from '@/components/Chat/Footer/MoveNotice';
import MovePlan from './MovePlan';
import MoveRun from './MoveRun';
import { relocationBuilt } from '@/utils/relocationSwitch';
import panel from './FileTreePanel.module.css';
import styles from './DesignSystemView.module.css';

/** While the view is open, a change is read at most this often. */
export const REREAD_MS = 1000;

// the second call reads again when something changed while the first one ran
const refresh = () => readHome().then(() => readHome());

const number = (n) => n.toLocaleString('en-US');
const clock = (at) => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** SRS-25 FR-4.1, FR-4.4: one button per connected library, and what the last one read. */
function Libraries({ libraries, checked }) {
  return (
    <>
      {libraries.map((l) => (
        <button key={l.id} type="button" className={panel.textBtn} aria-disabled={!!checked?.running} onClick={() => { if (!checked?.running) checkLibrary(l); }}>Check {l.name}</button>
      ))}
      <div role="status">
        {checked?.running && <p>Checking {checked.name}…</p>}
        {checked?.failed && <p>Could not read {checked.name}.</p>}
        {checked?.report && <p>{checked.name}: checked at {clock(checked.at)}. Open that file to change it.</p>}
      </div>
      {checked?.report && <HealthReport report={checked.report} mode="readonly" />}
    </>
  );
}

/** A button that goes away; a focus it had then goes to the button that stays. */
function PassingButton({ next, onClick, children }) {
  const button = useRef(null);
  useLayoutEffect(() => {
    const own = button.current;
    const to = next.current;
    return () => { if (document.activeElement === own) to?.focus(); };
  }, [next]);
  return <button ref={button} type="button" className={panel.textBtn} onClick={onClick}>{children}</button>;
}

/** SRS-25 FR-4.8: the six states of the report. */
function Audit() {
  const { status, report, old, progress, rest, library } = useStore($dsAudit);
  // an edit made in another tab sends no signal
  useEffect(() => { checkRevision(); }, []);
  const action = (label, onClick) => <button type="button" className={panel.textBtn} onClick={onClick}>{label}</button>;
  const running = status === 'running';
  const main = useRef(null);
  const failed = status === 'failed';
  const label = (running && 'Checking…') || (failed && 'Try again') || (report ? 'Check again' : 'Check design system');

  // the report on screen stays while a check runs: open lists, the scroll and the focus are the user's
  return (
    <>
      {status === 'none' && <p>Not checked yet.</p>}
      {failed && <div role="alert"><p>Could not read the design system.</p></div>}
      <div role="status">
        {running && progress && (
          <p>{progress.of ? `Reading page ${number(progress.page)} of ${number(progress.of)}` : `Reading components ${number(progress.done)} of ${number(progress.total)}`}</p>
        )}
      </div>
      {/* one button in one place, so that it keeps the focus whatever the check does */}
      <button ref={main} type="button" className={panel.textBtn} aria-disabled={running} onClick={() => { if (!running) checkAgain(); }}>{label}</button>
      {running && progress && <PassingButton next={main} onClick={stopAudit}>Stop</PassingButton>}
      {!running && rest && !old && report && !report.empty && <PassingButton next={main} onClick={checkRest}>Check the rest</PassingButton>}
      {report && !report.empty && <HealthReport report={report} old={old} />}
      {report?.empty && (
        <>
          {old && <p>May be out of date</p>}
          {report.empty === 'library-only' ? (
            <>
              <p>This file has no design system of its own. It uses {report.libraries.used.join(', ')}.</p>
              <p>Open that file and check it there.</p>
              <Libraries libraries={report.libraries.checkable} checked={library} />
            </>
          ) : (
            <>
              <p>No design system in this file yet.</p>
              {action('Ask the agent to design one', () => askDraft('Design a design system for this file.'))}
            </>
          )}
        </>
      )}
    </>
  );
}

export default function DesignSystemView() {
  const { status, home, notice } = useStore($dsHome);
  const [picking, setPicking] = useState(false);
  const change = useRef(null);
  const heading = useId();
  const title = useRef(null);
  const [toTitle] = useState(() => () => title.current);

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
      <h3 id={heading} ref={title} data-ds-title tabIndex={-1} className={styles.heading}>Design system</h3>
      {relocationBuilt() && (
        <>
          {/* FR-5.16: before any other result */}
          <MoveNotice inPanel next={toTitle} />
          <MoveRun fallback={title} />
          <MovePlan fallback={title} onChooseAnother={() => setPicking(true)} />
        </>
      )}
      <div role="status" data-home>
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
      <Audit />
    </section>
  );
}
