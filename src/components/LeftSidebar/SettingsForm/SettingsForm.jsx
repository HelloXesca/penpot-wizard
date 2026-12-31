import { useStore } from "@nanostores/react";
import { Fragment, useEffect, useRef, useState } from "react";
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
  ScaleIcon,
  BoltIcon,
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
  $levelEnabled,
  $startLevel,
  $imagesEnabled,
  $decisionsEnabled,
  $decisionModel,
  $fastEditsEnabled,
  $openaiApiKey,
  $openrouterApiKey,
  $isValidatedOpenai,
  $isValidatedOpenrouter,
  choosePrimaryProvider,
  setImageProviderOverride,
  setLevelModel,
  setSelectedImageModel,
  setLevelEnabled,
  setImagesEnabled,
  setDecisionsEnabled,
  setDecisionModel,
  setFastEditsEnabled,
} from "@/stores/settingsStore";
import {
  LEVELS,
  LEVEL_INFO,
  defaultModelForLevel,
  isLastLevelOn,
  OPENAI_DECISION_TEXT,
  decisionSummaryText,
} from "@/stores/aiSetupLogic";
import { DECISION_MODELS } from "@/assets/judgeQuestions";
import { judgeRoute } from "@/utils/decisionClient";
import { fastEditsBuilt } from "@/utils/fastEditSwitch";
import { projectSearchOn } from "@/projectSearch/switch";
import { PRIVACY_TEXT, PRIVACY_TEXTS } from "@/projectSearch/uiTexts";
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
  // SRS-20 FR-2: "Done" goes away with the steps, so the focus moves to "Edit"
  const editRef = useRef(null);
  const focusEdit = useRef(false);
  useEffect(() => {
    if (editing || !focusEdit.current) return;
    focusEdit.current = false;
    editRef.current?.focus();
  }, [editing]);
  const done = () => {
    focusEdit.current = true;
    setEditing(false);
  };

  // A setup that stops being complete (key rejected, provider changed) reopens the steps.
  useEffect(() => {
    if (!isConnected) setEditing(true);
  }, [isConnected]);

  if (isConnected && !editing) {
    return (
      <div className={styles.settingsForm}>
        <Summary onEdit={() => setEditing(true)} editRef={editRef} />
        <ProjectSearchInfo />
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
          <DecisionModelRow />
          {fastEditsBuilt() && <FastEditsRow />}
        </section>
      )}

      {isConnected && (
        <div className={styles.readyBanner} role="status">
          <CheckCircleIcon className={styles.readyIcon} aria-hidden />
          <span>Ready. You can start chatting.</span>
          <button type="button" className={styles.primaryButton} onClick={done}>
            Done
          </button>
        </div>
      )}

      <ProjectSearchInfo />
    </div>
  );
}

/** SRS-23 FR-5.4: the privacy text, to read again. */
function ProjectSearchInfo() {
  if (!projectSearchOn()) return null;
  return (
    <section className={styles.section} aria-labelledby="project-search-title">
      <h4 id="project-search-title" className={styles.stepTitle}>{PRIVACY_TEXTS.heading}</h4>
      <p className={styles.sectionDescription}>{PRIVACY_TEXT}</p>
      <p className={styles.sectionDescription}>{PRIVACY_TEXTS.covered}</p>
    </section>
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

/** A switch before a model row's label. Disabled = aria-disabled, still focusable (SRS-20 NFR-3). */
function RowSwitch({ id, label, checked, disabled = false, describedBy, onChange }) {
  return (
    <input
      type="checkbox"
      role="switch"
      id={id}
      aria-label={label}
      checked={checked}
      aria-disabled={disabled ? "true" : undefined}
      aria-describedby={describedBy}
      className={styles.rowSwitch}
      onChange={(e) => {
        if (!disabled) onChange(e.target.checked);
      }}
    />
  );
}

/** SRS-7 FR-2: a text model per intelligence level, most capable first. SRS-20 FR-8: each level has a switch. */
function LevelModelRows() {
  const primary = useStore($primaryProvider);
  const models = useStore($availableModels);
  const overrides = useStore($levelModels);
  const resolved = useStore($levelModelIds);
  const enabled = useStore($levelEnabled);
  const startLevel = useStore($startLevel);
  return (
    <div className={styles.modelRow}>
      <div className={styles.modelRowHeader}>
        <span id="level-models-title" className={styles.rowLabel}>
          <ChatBubbleLeftRightIcon className={styles.icon} aria-hidden /> Text, by intelligence level
        </span>
        <ProviderTag provider={primary} />
      </div>
      <small className={styles.helpText}>
        Pick the level for each message in the chat. Every message starts at {LEVEL_INFO[startLevel].label}.
      </small>
      {LEVELS.map((level) => {
        const override = overrides[level];
        const stale = Boolean(override) && !models.some((m) => m.id === override);
        const defaultId = defaultModelForLevel(primary, level, models);
        const on = enabled[level];
        const last = isLastLevelOn(enabled, level);
        return (
          <div key={level} className={styles.levelRow}>
            <div className={styles.levelRowHead}>
              <RowSwitch
                id={`level-on-${level}`}
                label={`${LEVEL_INFO[level].label} level`}
                checked={on}
                disabled={last}
                describedBy={[last ? `level-note-${level}` : null, on ? null : `level-off-${level}`].filter(Boolean).join(" ") || undefined}
                onChange={(next) => setLevelEnabled(level, next)}
              />
              <label htmlFor={`level-model-${level}`} className={styles.levelRowLabel}>
                {LEVEL_INFO[level].label}
              </label>
            </div>
            <div className={on ? undefined : styles.rowOff}>
              <ModelCombobox
                id={`level-model-${level}`}
                models={models}
                value={resolved[level]}
                onChange={(id) => setLevelModel(level, id)}
                disabled={!on || models.length === 0}
                placeholder="Search text models…"
              />
            </div>
            {!on ? (
              <small id={`level-off-${level}`} className={styles.helpText}>Off · not offered in the chat</small>
            ) : stale ? (
              <small className={styles.helpText}>
                <span className={styles.mono}>{override}</span> is no longer available. Using the default.
              </small>
            ) : override ? (
              <button
                type="button"
                className={styles.textButton}
                onClick={() => {
                  setLevelModel(level, "");
                  // this button goes away: the focus moves to the model field of the same level
                  document.getElementById(`level-model-${level}`)?.focus();
                }}
              >
                Use the default ({defaultId})
              </button>
            ) : (
              <small className={styles.helpText}>Default</small>
            )}
            {last && (
              <small id={`level-note-${level}`} className={styles.helpText}>At least one level stays on</small>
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
  const imagesOn = useStore($imagesEnabled);
  const [showOverride, setShowOverride] = useState(Boolean(override));
  const other = otherProvider(primary);
  const keyReady = keyStatus[imageProvider] === "valid";

  return (
    <div className={styles.modelRow}>
      <div className={styles.modelRowHeader}>
        <RowSwitch id="images-on" label="Images" checked={imagesOn} describedBy={imagesOn ? undefined : "images-off"} onChange={setImagesEnabled} />
        <label htmlFor="image-model" className={styles.rowLabel}>
          <PhotoIcon className={styles.icon} aria-hidden /> Images
        </label>
        <ProviderTag provider={imageProvider} />
      </div>

      {keyReady && models.length > 0 ? (
        <>
          <div className={imagesOn ? undefined : styles.rowOff}>
            <ModelCombobox
              id="image-model"
              models={models}
              value={selected}
              onChange={setSelectedImageModel}
              disabled={!imagesOn}
              placeholder="Search image models…"
            />
          </div>
          {!imagesOn ? (
            <small id="images-off" className={styles.helpText}>Off · the agent cannot generate images</small>
          ) : !selected ? (
            <small className={styles.helpText}>Choose an image model.</small>
          ) : null}
        </>
      ) : !imagesOn ? (
        <small id="images-off" className={styles.helpText}>Off · the agent cannot generate images</small>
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

/** SRS-20 FR-9.2 to FR-9.4: the decision model of the Opinion rules. Separate from the text models. */
function DecisionModelRow() {
  const primary = useStore($primaryProvider);
  const on = useStore($decisionsEnabled);
  const model = useStore($decisionModel);
  const withCombobox = primary === "openrouter";
  return (
    <div className={styles.modelRow}>
      <div className={styles.modelRowHeader}>
        <RowSwitch id="decisions-on" label="Decisions" checked={on} describedBy="decisions-help" onChange={setDecisionsEnabled} />
        {withCombobox ? (
          <label htmlFor="decision-model" className={styles.rowLabel}>
            <ScaleIcon className={styles.icon} aria-hidden /> Decisions
          </label>
        ) : (
          <span className={styles.rowLabel}>
            <ScaleIcon className={styles.icon} aria-hidden /> Decisions
          </span>
        )}
        <ProviderTag provider={primary} />
      </div>
      <small id="decisions-help" className={styles.helpText}>
        {on
          ? "Used by Opinion rules in Guardrails. A separate model from your text models."
          : "Off · Opinion rules in Guardrails do not run."}
      </small>
      <div className={on ? undefined : styles.rowOff}>
        {withCombobox ? (
          <ModelCombobox
            id="decision-model"
            models={DECISION_MODELS}
            value={model}
            onChange={setDecisionModel}
            disabled={!on}
            placeholder="Search decision models…"
          />
        ) : (
          <span id="decision-model" className={styles.staticModel}>{OPENAI_DECISION_TEXT}</span>
        )}
      </div>
    </div>
  );
}

/** SRS-34 FR-11.9: rendered only when fast edits are built in. It needs a decision route, not the Decisions switch. */
function FastEditsRow() {
  const primary = useStore($primaryProvider);
  const model = useStore($decisionModel);
  const on = useStore($fastEditsEnabled);
  const keys = { openai: useStore($openaiApiKey), openrouter: useStore($openrouterApiKey) };
  const valid = { openai: useStore($isValidatedOpenai), openrouter: useStore($isValidatedOpenrouter) };
  const route = judgeRoute({ judge: model, primaryProvider: primary, keys, valid });
  const to = primary === "openai" ? "OpenAI" : `${model === "jev" ? "TypeSafe" : "OpenAI"} through OpenRouter`;
  const sent = `your message and the names, texts, sizes and colours of the shapes of the board are sent to ${to}. No picture is sent.`;
  let help = `Off · every message goes to the agent. If you turn it on, ${sent}`;
  if (!route.available) help = route.message;
  else if (on) help = `A short message that asks for one small change is done at once, without the agent. To decide, ${sent}`;
  return (
    <div className={styles.modelRow}>
      <div className={styles.modelRowHeader}>
        <RowSwitch id="fast-edits-on" label="Fast edits" checked={on} disabled={!route.available} describedBy="fast-edits-help" onChange={setFastEditsEnabled} />
        <span className={styles.rowLabel}>
          <BoltIcon className={styles.icon} aria-hidden /> Fast edits
        </span>
      </div>
      <small id="fast-edits-help" className={styles.helpText}>{help}</small>
    </div>
  );
}

function Summary({ onEdit, editRef }) {
  const primary = useStore($primaryProvider);
  const imageProvider = useStore($imageProvider);
  const levelModelIds = useStore($levelModelIds);
  const image = useStore($selectedImageModel);
  const enabled = useStore($levelEnabled);
  const imagesOn = useStore($imagesEnabled);
  const decisionsOn = useStore($decisionsEnabled);
  const decisionModel = useStore($decisionModel);
  return (
    <section className={styles.summary} aria-labelledby="setup-summary-title">
      <div className={styles.summaryHeader}>
        <h3 id="setup-summary-title" className={styles.setupTitle}>
          <CheckCircleIcon className={styles.readyIcon} aria-hidden /> AI setup
        </h3>
        <button type="button" ref={editRef} className={styles.secondaryButton} onClick={onEdit}>
          <PencilSquareIcon className={styles.icon} aria-hidden /> Edit
        </button>
      </div>
      <dl className={styles.summaryList}>
        <dt><ServerStackIcon className={styles.icon} aria-hidden /> Provider</dt>
        <dd><ProviderTag provider={primary} /></dd>
        {LEVELS.map((level) => (
          <Fragment key={level}>
            <dt><ChatBubbleLeftRightIcon className={styles.icon} aria-hidden /> {LEVEL_INFO[level].label}</dt>
            {enabled[level] ? <dd className={styles.mono}>{levelModelIds[level]}</dd> : <dd>Off</dd>}
          </Fragment>
        ))}
        <dt><PhotoIcon className={styles.icon} aria-hidden /> Images</dt>
        <dd>
          {imagesOn && image ? (
            <>
              <span className={styles.mono}>{image}</span>
              {imageProvider !== primary && <> · {PROVIDER_INFO[imageProvider]?.name}</>}
            </>
          ) : (
            "Off"
          )}
        </dd>
        <dt><ScaleIcon className={styles.icon} aria-hidden /> Decisions</dt>
        <dd>
          {decisionsOn && decisionSummaryText(decisionModel, primary) ? (
            primary === "openai" ? decisionSummaryText(decisionModel, primary) : <span className={styles.mono}>{decisionSummaryText(decisionModel, primary)}</span>
          ) : (
            "Off"
          )}
        </dd>
      </dl>
    </section>
  );
}

export default SettingsForm;
