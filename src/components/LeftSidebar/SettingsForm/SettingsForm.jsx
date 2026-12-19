import { useStore } from "@nanostores/react";
import { Fragment, useEffect, useState } from "react";
import {
  CheckCircleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ServerStackIcon,
  KeyIcon,
  CubeIcon,
  PencilSquareIcon,
  ChatBubbleLeftRightIcon,
  PhotoIcon,
} from "@heroicons/react/24/outline";
import {
  $primaryProvider,
  $imageProviderOverride,
  $imageProvider,
  $keyStatus,
  $availableModels,
  $availableImageModels,
  $levelModels,
  $levelModelIds,
  $selectedImageModel,
  $isConnected,
  choosePrimaryProvider,
  setImageProviderOverride,
  setLevelModel,
  setSelectedImageModel,
} from "@/stores/settingsStore";
import { LEVELS, LEVEL_INFO, defaultModelForLevel } from "@/stores/aiSetupLogic";
import ModelCombobox from "./ModelCombobox";
import KeyField from "./KeyField";
import { PROVIDER_INFO, CAPABILITY_ICONS, otherProvider } from "./providerInfo";
import styles from "./SettingsForm.module.css";

const STEPS = ["Provider", "Key", "Models"];

/** Guided AI setup (SRS-4): provider first, then the key, then the models. */
function SettingsForm() {
  const primary = useStore($primaryProvider);
  const keyStatus = useStore($keyStatus);
  const isConnected = useStore($isConnected);
  const [editing, setEditing] = useState(!isConnected);

  // A setup that stops being complete (key rejected, provider changed) reopens the steps.
  useEffect(() => {
    if (!isConnected) setEditing(true);
  }, [isConnected]);

  if (isConnected && !editing) {
    return (
      <div className={styles.settingsForm}>
        <Summary onEdit={() => setEditing(true)} />
      </div>
    );
  }

  const step = !primary ? 0 : keyStatus[primary] !== "valid" ? 1 : 2;

  return (
    <div className={styles.settingsForm}>
      <header className={styles.setupHeader}>
        <h3 className={styles.setupTitle}>AI setup</h3>
        <ol className={styles.stepper} aria-label="Setup progress">
          {STEPS.map((label, i) => (
            <li
              key={label}
              className={`${styles.stepItem} ${i < step ? styles.stepDone : ""} ${i === step ? styles.stepCurrent : ""}`}
              aria-current={i === step ? "step" : undefined}
            >
              <span className={styles.stepNumber}>{i < step ? "✓" : i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
      </header>

      <section className={styles.section} aria-labelledby="setup-provider-title">
        <h4 id="setup-provider-title" className={styles.stepTitle}>
          <StepIcon Icon={ServerStackIcon} /> Where should your AI run?
        </h4>
        <ProviderCards value={primary} onChange={choosePrimaryProvider} />
      </section>

      {primary && (
        <section className={styles.section} aria-labelledby="setup-key-title">
          <h4 id="setup-key-title" className={styles.stepTitle}>
            <StepIcon Icon={KeyIcon} /> Add your {PROVIDER_INFO[primary].name} key
          </h4>
          <KeyField provider={primary} />
        </section>
      )}

      {primary && keyStatus[primary] === "valid" && (
        <section className={styles.section} aria-labelledby="setup-models-title">
          <h4 id="setup-models-title" className={styles.stepTitle}>
            <StepIcon Icon={CubeIcon} /> Models
          </h4>
          <p className={styles.sectionDescription}>
            We picked a default for each job. Change them any time.
          </p>
          <LevelModelRows />
          <ImageModelRow />
        </section>
      )}

      {isConnected && (
        <div className={styles.readyBanner} role="status">
          <CheckCircleIcon className={styles.readyIcon} aria-hidden />
          <span>Ready. You can start chatting.</span>
          <button type="button" className={styles.primaryButton} onClick={() => setEditing(false)}>
            Done
          </button>
        </div>
      )}
    </div>
  );
}

function ProviderCards({ value, onChange }) {
  const providers = Object.keys(PROVIDER_INFO);
  const onKeyDown = (e, index) => {
    if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
    const next = providers[(index + delta + providers.length) % providers.length];
    onChange(next);
    document.getElementById(`provider-card-${next}`)?.focus();
  };
  return (
    <div className={styles.providerCards} role="radiogroup" aria-labelledby="setup-provider-title">
      {providers.map((p, index) => {
        const info = PROVIDER_INFO[p];
        const selected = value === p;
        return (
          <button
            key={p}
            id={`provider-card-${p}`}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected || (!value && index === 0) ? 0 : -1}
            className={`${styles.providerCard} ${selected ? styles.providerCardSelected : ""}`}
            onClick={() => onChange(p)}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            <span className={styles.providerHead}>
              <span className={styles.providerIcon}><info.Icon className={styles.icon} aria-hidden /></span>
              <span className={styles.providerName}>{info.name}</span>
              {selected && <CheckCircleIcon className={styles.providerCheck} aria-hidden />}
            </span>
            <span className={styles.providerPitch}>{info.pitch}</span>
            <span className={styles.capabilities}>
              {info.capabilities.map((c) => {
                const CapIcon = CAPABILITY_ICONS[c];
                return (
                  <span key={c} className={styles.capability}>
                    <CapIcon className={styles.chipIcon} aria-hidden /> {c}
                  </span>
                );
              })}
            </span>
          </button>
        );
      })}
    </div>
  );
}

function StepIcon({ Icon }) {
  return (
    <span className={styles.stepIcon}>
      <Icon className={styles.icon} aria-hidden />
    </span>
  );
}

function ProviderTag({ provider }) {
  const info = PROVIDER_INFO[provider];
  if (!info) return null;
  return (
    <span className={styles.providerTag}>
      <info.Icon className={styles.chipIcon} aria-hidden /> {info.name}
    </span>
  );
}

/** SRS-7 FR-2: a text model per intelligence level, most capable first. */
function LevelModelRows() {
  const primary = useStore($primaryProvider);
  const models = useStore($availableModels);
  const overrides = useStore($levelModels);
  const resolved = useStore($levelModelIds);
  return (
    <div className={styles.modelRow}>
      <div className={styles.modelRowHeader}>
        <span id="level-models-title" className={styles.rowLabel}>
          <ChatBubbleLeftRightIcon className={styles.icon} aria-hidden /> Text, by intelligence level
        </span>
        <ProviderTag provider={primary} />
      </div>
      <small className={styles.helpText}>
        Pick the level for each message in the chat. Every message starts at Low.
      </small>
      {LEVELS.map((level) => {
        const override = overrides[level];
        const stale = Boolean(override) && !models.some((m) => m.id === override);
        const defaultId = defaultModelForLevel(primary, level, models);
        return (
          <div key={level} className={styles.levelRow}>
            <label htmlFor={`level-model-${level}`} className={styles.levelRowLabel}>
              {LEVEL_INFO[level].label}
            </label>
            <ModelCombobox
              id={`level-model-${level}`}
              models={models}
              value={resolved[level]}
              onChange={(id) => setLevelModel(level, id)}
              disabled={models.length === 0}
              placeholder="Search text models…"
            />
            {stale ? (
              <small className={styles.helpText}>
                <span className={styles.mono}>{override}</span> is no longer available. Using the default.
              </small>
            ) : override ? (
              <button type="button" className={styles.textButton} onClick={() => setLevelModel(level, "")}>
                Use the default ({defaultId})
              </button>
            ) : (
              <small className={styles.helpText}>Default</small>
            )}
          </div>
        );
      })}
    </div>
  );
}

function ImageModelRow() {
  const primary = useStore($primaryProvider);
  const override = useStore($imageProviderOverride);
  const imageProvider = useStore($imageProvider);
  const keyStatus = useStore($keyStatus);
  const models = useStore($availableImageModels);
  const selected = useStore($selectedImageModel);
  const [showOverride, setShowOverride] = useState(Boolean(override));
  const other = otherProvider(primary);
  const keyReady = keyStatus[imageProvider] === "valid";

  return (
    <div className={styles.modelRow}>
      <div className={styles.modelRowHeader}>
        <label htmlFor="image-model" className={styles.rowLabel}>
          <PhotoIcon className={styles.icon} aria-hidden /> Images
        </label>
        <ProviderTag provider={imageProvider} />
        <span className={styles.optionalTag}>Optional</span>
      </div>

      {keyReady && models.length > 0 ? (
        <>
          <ModelCombobox
            id="image-model"
            models={models}
            value={selected}
            onChange={setSelectedImageModel}
            placeholder="Search image models…"
          />
          {selected ? (
            <button type="button" className={styles.textButton} onClick={() => setSelectedImageModel("")}>
              Turn image generation off
            </button>
          ) : (
            <small className={styles.helpText}>Image generation is off. Choose a model to turn it on.</small>
          )}
        </>
      ) : keyReady ? (
        <small className={styles.helpText}>
          {PROVIDER_INFO[imageProvider].name} offers no image models for this key, so image generation is off.
        </small>
      ) : (
        <small className={styles.helpText}>Image generation is off until the {PROVIDER_INFO[imageProvider].name} key is verified.</small>
      )}

      <button
        type="button"
        className={styles.disclosure}
        aria-expanded={showOverride}
        aria-controls="image-override"
        onClick={() => setShowOverride((v) => !v)}
      >
        {showOverride ? <ChevronDownIcon className={styles.icon} /> : <ChevronRightIcon className={styles.icon} />}
        Use a different provider for images
      </button>

      {showOverride && (
        <div id="image-override" className={styles.overridePanel}>
          <div className={styles.radioGroup} role="radiogroup" aria-label="Image provider">
            {[primary, other].map((p) => (
              <label key={p} className={styles.radioOption}>
                <input
                  type="radio"
                  name="image-provider"
                  checked={imageProvider === p}
                  onChange={() => setImageProviderOverride(p === primary ? "" : p)}
                />
                {p === primary ? `Same as text (${PROVIDER_INFO[p].name})` : PROVIDER_INFO[p].name}
              </label>
            ))}
          </div>
          {override && <KeyField provider={override} />}
        </div>
      )}
    </div>
  );
}

function Summary({ onEdit }) {
  const primary = useStore($primaryProvider);
  const imageProvider = useStore($imageProvider);
  const levelModelIds = useStore($levelModelIds);
  const image = useStore($selectedImageModel);
  return (
    <section className={styles.summary} aria-labelledby="setup-summary-title">
      <div className={styles.summaryHeader}>
        <h3 id="setup-summary-title" className={styles.setupTitle}>
          <CheckCircleIcon className={styles.readyIcon} aria-hidden /> AI setup
        </h3>
        <button type="button" className={styles.secondaryButton} onClick={onEdit}>
          <PencilSquareIcon className={styles.icon} aria-hidden /> Edit
        </button>
      </div>
      <dl className={styles.summaryList}>
        <dt><ServerStackIcon className={styles.icon} aria-hidden /> Provider</dt>
        <dd><ProviderTag provider={primary} /></dd>
        {LEVELS.map((level) => (
          <Fragment key={level}>
            <dt><ChatBubbleLeftRightIcon className={styles.icon} aria-hidden /> {LEVEL_INFO[level].label}</dt>
            <dd className={styles.mono}>{levelModelIds[level]}</dd>
          </Fragment>
        ))}
        <dt><PhotoIcon className={styles.icon} aria-hidden /> Images</dt>
        <dd>
          {image ? (
            <>
              <span className={styles.mono}>{image}</span>
              {imageProvider !== primary && <> · {PROVIDER_INFO[imageProvider]?.name}</>}
            </>
          ) : (
            "Off"
          )}
        </dd>
      </dl>
    </section>
  );
}

export default SettingsForm;
