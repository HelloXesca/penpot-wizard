// SRS-25 FR-4.2, FR-4.3, FR-4.6, FR-4.8: the report of an audit. Every finding is here, whatever Show me says.
import { useState } from 'react';
import { useStore } from '@nanostores/react';
import { Collapsible, Section } from '@/components/Chat/Footer/FindingSections';
import { ShowNotice } from '@/components/Chat/Footer/findingContext';
import { areaText, headlineText } from '@/utils/health/report';
import { MOVE_TEXTS } from '@/assets/moveTexts';
import { $fix } from '@/stores/fixStore';
import styles from './HealthReport.module.css';

/** `mode` 'readonly': the report of another file, with no button on a finding. */
export default function HealthReport({ report, old, mode }) {
  const { areas, libraries, fixFirst, rest, ignored, mixed } = report;
  // what a Show could not do, until the next click or the next report
  const [notice, setNotice] = useState(null);
  const { result } = useStore($fix);
  return (
    <ShowNotice.Provider value={(text) => setNotice({ text, report })}>
      <div className={styles.report} onClickCapture={() => setNotice(null)}>
        <div role="status" tabIndex={-1} data-focus-home>
          <p className={styles.headline}>{headlineText(report)}</p>
          {old && <p>May be out of date</p>}
        </div>
        <div role="status">{notice?.report === report && <p>{notice.text}</p>}</div>
        {/* SRS-26 FR-3.10: what the last fix did */}
        <div role="status" data-testid="health-fix-result">{result}</div>
        <ul className={styles.areas}>
          {areas.map((a) => (
            <li key={a.id}>
              {areaText(a)}
              {a.id === 'place' && mixed && <p>{MOVE_TEXTS.mixedFile}</p>}
            </li>
          ))}
        </ul>
        {libraries.notConnected.length > 0 && (
          <p>{libraries.notConnected.map((name) => `Not checked: ${name} (not connected).`).join(' ')}</p>
        )}
        {fixFirst.length > 0 && <Section title="Fix first" items={fixFirst} mode={mode} />}
        {rest.map((a) => <Section key={a.id} title={a.name} items={a.findings} mode={mode} />)}
        {ignored.length > 0 && (
          <Collapsible label={`Ignored (${ignored.length})`} hideLabel="Hide ignored">
            <Section title="Ignored" items={ignored} mode="ignored" />
          </Collapsible>
        )}
      </div>
    </ShowNotice.Provider>
  );
}
