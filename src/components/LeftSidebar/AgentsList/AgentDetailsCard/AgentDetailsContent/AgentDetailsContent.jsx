import {
  DocumentTextIcon,
  ChatBubbleBottomCenterTextIcon,
  WrenchScrewdriverIcon,
} from "@heroicons/react/24/outline";
import { getToolById } from "@/stores/toolsStore";
import styles from "./AgentDetailsContent.module.css";

function AgentDetailsContent({ agent }) {
  // Helper function to get tool name by ID
  const getToolName = (toolId) => {
    const tool = getToolById(toolId);
    return tool ? tool.name : toolId;
  };

  return (
    <div className={styles.agentContent}>
      <div className={styles.fieldSection}>
        <strong className={styles.fieldTitle}>
          <DocumentTextIcon className={styles.fieldIcon} aria-hidden /> Description
        </strong>
        <div className={styles.fieldValue}>
          {agent.description}
        </div>
      </div>

      <div className={styles.fieldSection}>
        <strong className={styles.fieldTitle}>
          <ChatBubbleBottomCenterTextIcon className={styles.fieldIcon} aria-hidden /> System Prompt
        </strong>
        <pre className={styles.codeBlock}>
          <code>{agent.system}</code>
        </pre>
      </div>

      <div className={styles.fieldSection}>
        <strong className={styles.fieldTitle}>
          <WrenchScrewdriverIcon className={styles.fieldIcon} aria-hidden /> Linked Tools
          <span className={styles.fieldCount}>{(agent.toolIds || []).length}</span>
        </strong>
        <div className={styles.linkedItems}>
          {(agent.toolIds || []).map((toolId) => (
            <span key={toolId} className={styles.linkedItem}>
              {getToolName(toolId)}
            </span>
          ))}
          {(!agent.toolIds || agent.toolIds.length === 0) && (
            <span className={styles.noItems}>None</span>
          )}
        </div>
      </div>
    </div>
  );
}

export default AgentDetailsContent;
