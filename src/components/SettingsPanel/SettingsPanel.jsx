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
import { $isSettingsPanelClosing, openSettingsPanel, requestCloseSettingsPanel } from "@/stores/settingsPanelStore";
import {
  CpuChipIcon,
  UserGroupIcon,
  WrenchScrewdriverIcon,
  AcademicCapIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/outline";
import styles from "./SettingsPanel.module.css";

function SettingsPanel({ isOpen, onClose, bar }) {
  const penpotTheme = useStore($penpotTheme);
  const isClosing = useStore($isSettingsPanelClosing);
  const [activeTab, setActiveTab] = useState("settings");
  const isConnected = useStore($isConnected);
  const skillsTabRequest = useStore($skillsTabRequest);

  const isConfigComplete = isConnected;
  const modelsTabRef = useRef(null);
  const skillsTabRef = useRef(null);
  const focusSkillsTab = useRef(false);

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
      focusSkillsTab.current = true;
    }
  }, [skillsTabRequest, isConfigComplete]);

  // the "Review" button that asked for the tab is behind the panel now, so the focus moves to the tab
  useEffect(() => {
    if (!focusSkillsTab.current || activeTab !== "skills" || !skillsTabRef.current) return;
    focusSkillsTab.current = false;
    skillsTabRef.current.focus();
  });

  // Escape closes Settings, unless an inner control took it, text is being entered, a question is open or a draft
  // (data-keeps-escape, on any tab) would be lost. Not while the setup is incomplete: there is nothing to go back to.
  useEffect(() => {
    if (!isOpen || !isConfigComplete) return undefined;
    const onKeyDown = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (e.target.closest?.('input:not([type="checkbox"]):not([type="radio"]), textarea, select, [role="alertdialog"]')) return;
      if (document.querySelector("[data-keeps-escape]")) return;
      e.preventDefault();
      // the header keeps this button's node when it becomes "Open settings"
      document.querySelector('button[aria-label="Close settings"]')?.focus();
      requestCloseSettingsPanel();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isConfigComplete]);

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
        {bar}
        <div className={styles.tabs} role="tablist" aria-label="Settings">
          <button
            ref={modelsTabRef}
            className={`${styles.tab} ${
              activeTab === "settings" ? styles.active : ""
            }`}
            onClick={() => setActiveTab("settings")}
            id="settings-tab-settings"
            role="tab"
            aria-selected={activeTab === "settings"}
            aria-controls="settings-panel-settings"
            title="Models"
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
            id="settings-tab-agents"
            role="tab"
            aria-selected={activeTab === "agents"}
            aria-controls="settings-panel-agents"
            disabled={!isConfigComplete}
            title={!isConfigComplete ? "Set up Models first" : "Agents"}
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
            id="settings-tab-tools"
            role="tab"
            aria-selected={activeTab === "tools"}
            aria-controls="settings-panel-tools"
            disabled={!isConfigComplete}
            title={!isConfigComplete ? "Set up Models first" : "Tools"}
            aria-describedby={!isConfigComplete ? "settings-lock-hint" : undefined}
          >
            <WrenchScrewdriverIcon className={styles.tabIcon} aria-hidden="true" />
            Tools
          </button>
          <button
            ref={skillsTabRef}
            className={`${styles.tab} ${
              activeTab === "skills" ? styles.active : ""
            } ${!isConfigComplete ? styles.disabled : ""}`}
            onClick={() => setActiveTab("skills")}
            id="settings-tab-skills"
            role="tab"
            aria-selected={activeTab === "skills"}
            aria-controls="settings-panel-skills"
            disabled={!isConfigComplete}
            title={!isConfigComplete ? "Set up Models first" : "Skills"}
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
            id="settings-tab-guardrails"
            role="tab"
            aria-selected={activeTab === "guardrails"}
            aria-controls="settings-panel-guardrails"
            disabled={!isConfigComplete}
            title={!isConfigComplete ? "Set up Models first" : "Guardrails"}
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
            id="settings-panel-settings"
            role="tabpanel"
            aria-labelledby="settings-tab-settings"
            className={`${styles.tabPanel} ${
              activeTab === "settings" ? styles.active : ""
            }`}
          >
            <SettingsForm />
          </div>
          <div
            id="settings-panel-agents"
            role="tabpanel"
            aria-labelledby="settings-tab-agents"
            className={`${styles.tabPanel} ${
              activeTab === "agents" ? styles.active : ""
            }`}
          >
            <AgentsList />
          </div>
          <div
            id="settings-panel-tools"
            role="tabpanel"
            aria-labelledby="settings-tab-tools"
            className={`${styles.tabPanel} ${
              activeTab === "tools" ? styles.active : ""
            }`}
          >
            <Tools />
          </div>
          <div
            id="settings-panel-skills"
            role="tabpanel"
            aria-labelledby="settings-tab-skills"
            className={`${styles.tabPanel} ${
              activeTab === "skills" ? styles.active : ""
            }`}
          >
            <Skills />
          </div>
          <div
            id="settings-panel-guardrails"
            role="tabpanel"
            aria-labelledby="settings-tab-guardrails"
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
