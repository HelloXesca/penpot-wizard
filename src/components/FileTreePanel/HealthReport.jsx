// SRS-25 FR-4.2, FR-4.3, FR-4.6, FR-4.8: the report of an audit. Every finding is here, whatever Show me says.
import { useState } from 'react';
import { Collapsible, Section } from '@/components/Chat/Footer/FindingSections';
import { ShowNotice } from '@/components/Chat/Footer/findingContext';
import { areaText, headlineText } from '@/utils/health/report';
import styles from './HealthReport.module.css';

export default function HealthReport({ report, old }) {
  const { areas, libraries, fixFirst, rest, ignored } = report;
  const [notice, setNotice] = useState(null);
  return (
    <ShowNotice.Provider value={setNotice}>
      <div className={styles.report}>
        <div role="status">
          <p className={styles.headline}>{headlineText(report)}</p>
          {old && <p>May be out of date</p>}
        </div>
        <div role="status">{notice && <p>{notice}</p>}</div>
        <ul className={styles.areas}>
          {areas.map((a) => <li key={a.id}>{areaText(a)}</li>)}
        </ul>
        {libraries.notConnected.length > 0 && (
          <p>{libraries.notConnected.map((name) => `Not checked: ${name} (not connected).`).join(' ')}</p>
        )}
        {fixFirst.length > 0 && <Section title="Fix first" items={fixFirst} />}
        {rest.map((a) => <Section key={a.id} title={a.name} items={a.findings} />)}
        {ignored.length > 0 && (
          <Collapsible label={`Ignored (${ignored.length})`} hideLabel="Hide ignored">
            <Section title="Ignored" items={ignored} mode="ignored" />
          </Collapsible>
        )}
      </div>
    </ShowNotice.Provider>
  );
}
