import { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { useStore } from "@nanostores/react";
import SettingsForm from "@/components/LeftSidebar/SettingsForm/SettingsForm";
import AgentsList from "@/components/LeftSidebar/AgentsList/AgentsList";
import Tools from "@/components/LeftSidebar/Tools/Tools";
import Skills from "@/components/LeftSidebar/Skills/Skills";
import Guardrails from "./Guardrails/Guardrails";
import { $skillsTabRequest } from "@/stores/fileSkillsStore";
import { $isConnected } from "@/stores/settingsStore";
import { $penpotTheme } from "@/stores/penpotStore";
import { $isSettingsPanelClosing, openSettingsPanel } from "@/stores/settingsPanelStore";
import {
  CpuChipIcon,
  UserGroupIcon,
  WrenchScrewdriverIcon,
  AcademicCapIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/outline";
import styles from "./SettingsPanel.module.css";

function SettingsPanel({ isOpen, onClose }) {
  const penpotTheme = useStore($penpotTheme);
  const isClosing = useStore($isSettingsPanelClosing);
  const [activeTab, setActiveTab] = useState("settings");
  const isConnected = useStore($isConnected);
  const skillsTabRequest = useStore($skillsTabRequest);

  const isConfigComplete = isConnected;
  const modelsTabRef = useRef(null);

  // SRS-20 FR-2.5: the "Models" link in the Opinion status opens the Models tab and moves focus there.
  const openModels = () => {
    setActiveTab("settings");
    modelsTabRef.current?.focus();
  };

  useEffect(() => {
    if (!isConfigComplete && isOpen) {
      setActiveTab("settings");
    }
  }, [isConfigComplete, isOpen]);

  // SRS-8 FR-5.4: "Review" in the chat's file-skills notice opens the Skills tab.
  useEffect(() => {
    if (skillsTabRequest > 0 && isConfigComplete) {
      openSettingsPanel();
      setActiveTab("skills");
    }
  }, [skillsTabRequest, isConfigComplete]);

  const handleAnimationEnd = () => {
    if (isClosing) {
      onClose();
    }
  };

  const shouldRender = isOpen || isClosing;
  if (!shouldRender) return null;

  return createPortal(
    <div data-theme={penpotTheme} className={styles.themeWrapper}>
      <div
          className={`${styles.panel} ${isClosing ? styles.closing : ""}`}
          role="dialog"
          aria-label="Settings panel"
          onAnimationEnd={handleAnimationEnd}
        >
        <div className={styles.tabs}>
          <button
            ref={modelsTabRef}
            className={`${styles.tab} ${
              activeTab === "settings" ? styles.active : ""
            }`}
            onClick={() => setActiveTab("settings")}
          >
            <CpuChipIcon className={styles.tabIcon} aria-hidden="true" />
            Models
            <span
              className={
                !isConfigComplete ? styles.warningDot : styles.successDot
              }
            />
          </button>
          <button
            className={`${styles.tab} ${
              activeTab === "agents" ? styles.active : ""
            } ${!isConfigComplete ? styles.disabled : ""}`}
            onClick={() => setActiveTab("agents")}
            disabled={!isConfigComplete}
            title={!isConfigComplete ? "Set up Models first" : undefined}
            aria-describedby={!isConfigComplete ? "settings-lock-hint" : undefined}
          >
            <UserGroupIcon className={styles.tabIcon} aria-hidden="true" />
            Agents
          </button>
          <button
            className={`${styles.tab} ${
              activeTab === "tools" ? styles.active : ""
            } ${!isConfigComplete ? styles.disabled : ""}`}
            onClick={() => setActiveTab("tools")}
            disabled={!isConfigComplete}
            title={!isConfigComplete ? "Set up Models first" : undefined}
            aria-describedby={!isConfigComplete ? "settings-lock-hint" : undefined}
          >
            <WrenchScrewdriverIcon className={styles.tabIcon} aria-hidden="true" />
            Tools
          </button>
          <button
            className={`${styles.tab} ${
              activeTab === "skills" ? styles.active : ""
            } ${!isConfigComplete ? styles.disabled : ""}`}
            onClick={() => setActiveTab("skills")}
            disabled={!isConfigComplete}
            title={!isConfigComplete ? "Set up Models first" : undefined}
            aria-describedby={!isConfigComplete ? "settings-lock-hint" : undefined}
          >
            <AcademicCapIcon className={styles.tabIcon} aria-hidden="true" />
            Skills
          </button>
          <button
            className={`${styles.tab} ${
              activeTab === "guardrails" ? styles.active : ""
            } ${!isConfigComplete ? styles.disabled : ""}`}
            onClick={() => setActiveTab("guardrails")}
            disabled={!isConfigComplete}
            title={!isConfigComplete ? "Set up Models first" : undefined}
            aria-describedby={!isConfigComplete ? "settings-lock-hint" : undefined}
          >
            <ShieldCheckIcon className={styles.tabIcon} aria-hidden="true" />
            Guardrails
          </button>
        </div>

        {!isConfigComplete && (
          <p id="settings-lock-hint" className={styles.lockHint}>
            Set up Models to unlock Agents, Tools, Skills and Guardrails.
          </p>
        )}

        <div className={styles.tabContent}>
          <div
            className={`${styles.tabPanel} ${
              activeTab === "settings" ? styles.active : ""
            }`}
          >
            <SettingsForm />
          </div>
          <div
            className={`${styles.tabPanel} ${
              activeTab === "agents" ? styles.active : ""
            }`}
          >
            <AgentsList />
          </div>
          <div
            className={`${styles.tabPanel} ${
              activeTab === "tools" ? styles.active : ""
            }`}
          >
            <Tools />
          </div>
          <div
            className={`${styles.tabPanel} ${
              activeTab === "skills" ? styles.active : ""
            }`}
          >
            <Skills />
          </div>
          <div
            className={`${styles.tabPanel} ${
              activeTab === "guardrails" ? styles.active : ""
            }`}
          >
            <Guardrails onOpenModels={openModels} />
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default SettingsPanel;
