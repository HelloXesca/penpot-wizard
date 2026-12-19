import { useState } from "react";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  PencilIcon,
  TrashIcon,
  WrenchScrewdriverIcon,
  CommandLineIcon,
  UserIcon,
} from "@heroicons/react/24/outline";
import { AgentIcon } from "@/utils/agentIcons";
import AgentDetailsContent from "./AgentDetailsContent/AgentDetailsContent";
import AgentSkillsChecklist from "@/components/LeftSidebar/Skills/AgentSkillsChecklist";
import styles from "./AgentDetailsCard.module.css";

function AgentDetailsCard({ agent, onEdit, onDelete }) {
  const [isExpanded, setIsExpanded] = useState(false);

  const toggleExpanded = () => {
    setIsExpanded(!isExpanded);
  };

  return (
    <div className={styles.agentItem}>
      <div className={styles.agentHeader}>
        <button
          className={styles.agentHeaderButton}
          onClick={toggleExpanded}
          aria-expanded={isExpanded}
        >
          <AgentIcon iconName={agent?.icon} className={styles.agentListIcon} aria-hidden />
          <div className={styles.agentInfo}>
            <div className={styles.agentNameRow}>
              <h4 className={styles.agentName}>{agent.name}</h4>
              <div className={styles.badgeContainer}>
                <span
                  className={`${styles.agentType} ${
                    styles[agent.type || "system"]
                  }`}
                >
                  {agent.type || "system"}
                </span>
                {agent.isUserCreated && (
                  <span className={`${styles.agentType} ${styles.userCreated}`}>
                    <UserIcon className={styles.badgeIcon} aria-hidden /> User Created
                  </span>
                )}
                <span className={styles.infoChip} title="Tools this agent can use">
                  <WrenchScrewdriverIcon className={styles.badgeIcon} aria-hidden />
                  {(agent.toolIds || []).length} tools
                </span>
                {agent.executionMode && agent.executionMode !== "tools" && (
                  <span className={styles.infoChip} title={`Execution mode: ${agent.executionMode}`}>
                    <CommandLineIcon className={styles.badgeIcon} aria-hidden />
                    {agent.executionMode === "code" ? "Code mode" : "Hybrid"}
                  </span>
                )}
              </div>
            </div>
            <span className={styles.agentTechnicalName}>
              {agent.id}
            </span>
          </div>
          {isExpanded ? (
            <ChevronDownIcon className={styles.chevronIcon} />
          ) : (
            <ChevronRightIcon className={styles.chevronIcon} />
          )}
        </button>

        {agent.isUserCreated && (
          <div className={styles.agentActions}>
            <button
              className={styles.actionButton}
              onClick={() => onEdit(agent)}
              title="Edit agent"
              aria-label={`Edit ${agent.name}`}
            >
              <PencilIcon className={styles.actionIcon} aria-hidden />
            </button>
            <button
              className={styles.actionButton}
              onClick={() => onDelete(agent.id, agent.type)}
              title="Delete agent"
              aria-label={`Delete ${agent.name}`}
            >
              <TrashIcon className={styles.actionIcon} aria-hidden />
            </button>
          </div>
        )}
      </div>

      {isExpanded && (
        <>
          <AgentDetailsContent agent={agent} />
          {/* SRS-8 FR-4.2 */}
          <div className={styles.skillsSection}>
            <AgentSkillsChecklist agentId={agent.id} agentName={agent.name} />
          </div>
        </>
      )}
    </div>
  );
}

export default AgentDetailsCard;
