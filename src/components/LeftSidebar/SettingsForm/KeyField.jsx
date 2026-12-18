import { useStore } from "@nanostores/react";
import { useState } from "react";
import {
  EyeIcon,
  EyeSlashIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
  ArrowPathIcon,
  LockClosedIcon,
  ArrowTopRightOnSquareIcon,
} from "@heroicons/react/24/outline";
import {
  $openaiApiKey,
  $openrouterApiKey,
  $openaiError,
  $openrouterError,
  $keyStatus,
  setProviderKey,
  checkProviderKey,
} from "@/stores/settingsStore";
import { PROVIDER_INFO } from "./providerInfo";
import styles from "./SettingsForm.module.css";

/**
 * Key input for one provider (SRS-4 FR-2): masked with a show control, checked automatically
 * on paste, on Enter and when the field loses focus. Status and errors sit right under the field.
 */
export default function KeyField({ provider }) {
  const info = PROVIDER_INFO[provider];
  const key = useStore(provider === "openai" ? $openaiApiKey : $openrouterApiKey);
  const error = useStore(provider === "openai" ? $openaiError : $openrouterError);
  const status = useStore($keyStatus)[provider];
  const [visible, setVisible] = useState(false);
  const inputId = `${provider}-key`;
  const statusId = `${provider}-key-status`;

  const check = () => {
    if (status === "unchecked") checkProviderKey(provider);
  };

  return (
    <div className={styles.keyField}>
      <label htmlFor={inputId} className={styles.label}>
        {info.name} API key
      </label>
      <div className={styles.keyInputRow}>
        <input
          id={inputId}
          type={visible ? "text" : "password"}
          value={key}
          onChange={(e) => setProviderKey(provider, e.target.value.trim())}
          onPaste={() => setTimeout(() => checkProviderKey(provider), 0)}
          onBlur={check}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              checkProviderKey(provider);
            }
          }}
          className={`${styles.input} ${status === "invalid" ? styles.inputError : ""}`}
          placeholder={info.keyPlaceholder}
          autoComplete="off"
          spellCheck={false}
          aria-invalid={status === "invalid"}
          aria-describedby={statusId}
        />
        <button
          type="button"
          className={styles.iconButton}
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide key" : "Show key"}
          aria-pressed={visible}
        >
          {visible ? <EyeSlashIcon className={styles.icon} /> : <EyeIcon className={styles.icon} />}
        </button>
      </div>

      <div id={statusId} className={styles.keyStatus} role="status" aria-live="polite">
        {status === "checking" && (
          <span className={styles.statusChecking}>
            <ArrowPathIcon className={`${styles.statusIcon} ${styles.spin}`} aria-hidden /> Checking the key…
          </span>
        )}
        {status === "valid" && (
          <span className={styles.statusValid}>
            <CheckCircleIcon className={styles.statusIcon} aria-hidden /> Key verified
          </span>
        )}
        {status === "invalid" && (
          <span className={styles.statusError}>
            <ExclamationCircleIcon className={styles.statusIcon} aria-hidden /> {error}
          </span>
        )}
        {status === "unchecked" && (
          <span className={styles.statusHint}>Press Enter or leave the field to check the key.</span>
        )}
        {status === "empty" && (
          <span className={styles.statusHint}>
            Paste a key and it is checked straight away.{" "}
            <a href={info.keyUrl} target="_blank" rel="noopener noreferrer" className={styles.link}>
              Get your {info.name} key
              <ArrowTopRightOnSquareIcon className={styles.linkIcon} aria-hidden />
              <span className={styles.srOnly}> (opens in a new tab)</span>
            </a>
          </span>
        )}
      </div>
      <p className={styles.privacyNote}>
        <LockClosedIcon className={styles.statusIcon} aria-hidden /> Your key stays in this browser and is only sent to {info.name}.
      </p>
    </div>
  );
}
