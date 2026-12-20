// SRS-16 FR-11.1 to FR-11.6, NFR-6: what the "Design judge" group of the Guardrails tab prints. Pure:
// no store, no request. The component passes the settings in.
import { judgeRoute } from './decisionClient';

/** FR-11.3, in this order. */
export const JUDGE_OPTIONS = [
  { id: 'luna', label: 'OpenAI GPT-6 Luna', short: 'Luna', family: 'openai' },
  { id: 'jev', label: 'TypeSafe Jev', short: 'Jev', family: 'typesafe' },
];
export const PROVIDER_NAME = { openai: 'OpenAI', openrouter: 'OpenRouter' };

const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);

/** An id with a '/' has its maker before it ('openai/gpt-6' -> 'openai'); a bare id is OpenAI's on the OpenAI provider. */
export function modelFamily(provider, modelId) {
  if (typeof modelId !== 'string' || modelId === '') return '';
  const i = modelId.indexOf('/');
  if (i > 0) return modelId.slice(0, i).toLowerCase();
  return provider === 'openai' ? 'openai' : '';
}

/** FR-11.6, R-8: some level's model is of the judge's family. */
export function sameFamily({ judge, primaryProvider, levelModelIds = {} }) {
  const family = JUDGE_OPTIONS.find((o) => o.id === judge)?.family;
  if (!family) return false;
  return Object.values(levelModelIds ?? {}).some((id) => modelFamily(primaryProvider, id) === family);
}

/**
 * Everything the group prints.
 * @param {{ g: object, primaryProvider: string, keys: object, valid: object, levelModelIds?: object, openrouterInUse: boolean }} a
 */
export function judgeGroupView({ g, primaryProvider, keys, valid, levelModelIds = {}, openrouterInUse }) {
  const routeOf = (id) => judgeRoute({ judge: id, primaryProvider, keys, valid });
  const chosen = JUDGE_OPTIONS.find((o) => o.id === g.judgeModel) ?? JUDGE_OPTIONS[0];
  const chosenRoute = routeOf(chosen.id);
  const on = g.suggest === true && g.judge === true;
  const lunaThrough = PROVIDER_NAME[primaryProvider] ?? 'your provider';
  const options = JUDGE_OPTIONS.map((o) => {
    const r = routeOf(o.id);
    return {
      id: o.id,
      label: o.label,
      line: o.id === 'luna'
        ? `Image input is production-ready. Through ${lunaThrough}.`
        : 'Cheaper. Image input is experimental at TypeSafe. Through OpenRouter.',
      checked: chosen.id === o.id,
      disabled: !r.available,
      reason: r.available ? '' : r.message,
    };
  });
  const jev = options.find((o) => o.id === 'jev');
  const jevNeedsKey = routeOf('jev').needs === 'openrouter';
  const billedBy = PROVIDER_NAME[chosenRoute.route] ?? 'your provider';
  return {
    masterDisabled: !g.suggest,
    subDisabled: !g.suggest || !g.judge,
    masterHelp: `Sends a picture of the design to a decision model, which answers questions the measurements cannot. Under $0.002 per run with ${chosen.short}; billed by ${billedBy}. With Jev the picture goes to TypeSafe through OpenRouter.`,
    options,
    notice: on && !chosenRoute.available
      ? `${chosen.short} is not available: it ${lowerFirst(chosenRoute.message)}. The judge does not run until the key is valid.`
      : '',
    showKeyField: Boolean(on && !openrouterInUse),
    keyNeeded: Boolean(jev.disabled && jevNeedsKey),
    keyHint: jev.disabled && jevNeedsKey && on && openrouterInUse ? 'Add a working OpenRouter key in Settings > Models.' : '',
    reviewHelp: g.reviewAfterTurn
      ? 'Judges one screen the agent changed, in the review after each turn.'
      : 'Does nothing until "Review after each turn" is on.',
    unsureHelp: 'Adds up to 3 judgements the judge was not sure about, marked Unsure.',
    familyNote: g.judge && sameFamily({ judge: chosen.id, primaryProvider, levelModelIds })
      ? "The judge and the agent are from the same model family. Judges tend to be lenient with their own family's work."
      : '',
  };
}
