// Test kit for SRS-20 P2: old-style settings through the REAL migration, and v2 writers. Not a test file.
// Import '@/stores/__tests__/beautyMemoryStorage' first in the test (Node 26 hides jsdom's localStorage).
import './beautyMemoryStorage';
import { GUARDRAILS_DEFAULTS } from '@/stores/settingsStore';
import { migrateGuardrails, withTypeOn, withLevelSwitch } from '@/utils/guardrailSettings';
import { GUARDRAIL_RULES, LEVELS } from '@/utils/guardrailRules';

/** The v2 value only, for pure tests. */
export const v2Old = (_settings, patch = {}) => migrateGuardrails({ ...GUARDRAILS_DEFAULTS, rules: {}, ...patch }).v2;

/** $guardrailsV2 = migrate(old defaults + patch), $decisionModel = patch.judgeModel ?? 'luna', $decisionsEnabled = true. */
export function setOld(settings, patch = {}) {
  settings.$guardrailsV2.set(v2Old(settings, patch));
  settings.$decisionModel.set(patch.judgeModel ?? 'luna');
  settings.$decisionsEnabled.set(true);
}

export function setType(settings, typeId, on) {
  settings.$guardrailsV2.set(withTypeOn(settings.$guardrailsV2.get(), typeId, on));
}

export function setSwitch(settings, ruleId, level, column, on) {
  settings.$guardrailsV2.set(withLevelSwitch(settings.$guardrailsV2.get(), ruleId, level, column, on));
}

/** Every live switch of a column (a type's rules only with `type`). */
export function setAll(settings, column, on, { type } = {}) {
  let v2 = settings.$guardrailsV2.get();
  for (const r of GUARDRAIL_RULES) {
    if (type && r.type !== type) continue;
    for (const l of LEVELS) v2 = withLevelSwitch(v2, r.id, l, column, on);
  }
  settings.$guardrailsV2.set(v2);
}
