import { getAgentById } from '@/stores/agentsStore';
import { AgentIcon } from '@/utils/agentIcons';
import { LEVEL_INFO } from '@/stores/aiSetupLogic';
import { useStore } from '@nanostores/react';
import { $usageLedger } from '@/stores/usageStore';
import { answerCostText } from '@/utils/usageLabels';
import styles from './AgentBadge.module.css';

/**
 * Badge that displays agent icon and name for assistant messages, and the intelligence level the
 * answer ran on (SRS-7) when the message recorded one. The model id is in the tooltip.
 */
function AgentBadge({ agentId, level, modelId, costKey, fastEdit }) {
  const ledger = useStore($usageLedger);
  if (!agentId) return null;
  const costText = answerCostText(ledger.entries, costKey);

  const agent = getAgentById(agentId);
  const displayName = agent?.name || agentId;

  return (
    <div className={styles.agentBadge}>
      <AgentIcon iconName={agent?.icon} className={styles.agentIcon} aria-hidden />
      <span className={styles.agentName} title={costText || undefined}>{displayName}</span>
      {/* SRS-34 FR-11.5: no model wrote this reply */}
      {fastEdit && <span className={styles.level}>Fast edit</span>}
      {LEVEL_INFO[level] && (
        <span
          className={styles.level}
          title={modelId ? `${LEVEL_INFO[level].label} · ${modelId}` : undefined}
        >
          {LEVEL_INFO[level].label}
        </span>
      )}
    </div>
  );
}

export default AgentBadge;
