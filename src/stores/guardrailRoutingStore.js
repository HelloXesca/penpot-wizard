// SRS-20 FR-6.1: the store side of guardrailRouting: the Opinion gate on the current settings and the one place the
// decision model's route is computed. Must not import beautyLintStore, judgeStore or beautyReview (they import this).
import {
  $guardrailsV2, $decisionsEnabled, $decisionModel, $primaryProvider, $openaiApiKey, $openrouterApiKey,
  $isValidatedOpenai, $isValidatedOpenrouter,
} from '@/stores/settingsStore';
import { judgeRoute } from '@/utils/decisionClient';
import { opinionGate } from '@/utils/guardrailRouting';

let routeOverride = null;

/** The decision model's route on the current settings (sync, pure judgeRoute). The ONE place the route is computed. */
export function decisionRouteNow() {
  if (routeOverride) return routeOverride();
  return judgeRoute({
    judge: $decisionModel.get(),
    primaryProvider: $primaryProvider.get(),
    keys: { openai: $openaiApiKey.get(), openrouter: $openrouterApiKey.get() },
    valid: { openai: $isValidatedOpenai.get(), openrouter: $isValidatedOpenrouter.get() },
  });
}

/** FR-6.1 on the current settings. { ok: true, judge, route } | { ok: false, reason: 'off'|'decisions-off'|'key', provider? } */
export function opinionGateNow() {
  let route;
  try {
    route = decisionRouteNow();
  } catch {
    route = null;
  }
  const g = opinionGate($guardrailsV2.get(), { decisionsEnabled: $decisionsEnabled.get(), primaryKeyValid: route?.available === true });
  if (g.ok) return { ok: true, judge: $decisionModel.get(), route: route.route };
  if (g.reason !== 'key') return g;
  const provider = route?.needs === 'openrouter' ? 'OpenRouter' : route?.needs === 'openai' ? 'OpenAI' : 'provider';
  return { ok: false, reason: 'key', provider };
}

export const opinionRunsNow = () => opinionGateNow().ok;

/** Test seam: replace the route function. null restores the default. */
export function __setDecisionRoute(fn) { routeOverride = typeof fn === 'function' ? fn : null; }
