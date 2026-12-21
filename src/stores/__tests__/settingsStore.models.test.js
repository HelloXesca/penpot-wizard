// @covers SRS-20 AC-9, SRS-20 AC-10
// SRS-20 FR-8 (text levels on and off, start level, picker), FR-9 (Images and Decisions switches, decision model),
// FR-11.6 (images migration): the settings store. The network is mocked as in settingsStore.aiSetup.test.js.
import '@/stores/__tests__/beautyMemoryStorage'; // FIRST
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('openai', () => ({
  default: class {
    constructor({ apiKey }) { this.apiKey = apiKey; }
    get models() {
      const ok = this.apiKey.startsWith('good');
      return {
        list: async () => {
          if (!ok) { const e = new Error('401'); e.status = 401; throw e; }
          return { data: [
            { id: 'gpt-6-luna', created: 3 }, { id: 'gpt-6.1-terra', created: 4 },
            { id: 'gpt-image-2.6-flare', created: 2 },
          ] };
        },
      };
    }
  },
}));

globalThis.fetch = vi.fn(async (url, opts = {}) => {
  const ok = (opts.headers?.Authorization || '').startsWith('Bearer good');
  if (String(url).endsWith('/key')) return { ok, status: ok ? 200 : 401, json: async () => ({}) };
  return { ok: true, status: 200, json: async () => ({ data: [] }) };
});

const S = await import('@/stores/settingsStore');
const {
  $levelEnabled, $startLevel, $intelligenceLevel, $levelModels, $levelModelIds, $imagesEnabled, $decisionsEnabled,
  $decisionModel, $primaryProvider, $imageProviderOverride, $modelCatalog, $selectedImageModel, $openaiApiKey,
  $openrouterApiKey, $isValidatedOpenai, $isValidatedOpenrouter, $isConnected,
} = S;

const ALL_ON = { ultra: true, high: true, medium: true, low: true };
const TEXT = [
  { id: 'gpt-6-luna', name: 'gpt-6-luna', provider: 'openai' },
  { id: 'gpt-6.1-terra', name: 'gpt-6.1-terra', provider: 'openai' },
];
const IMAGES = [
  { id: 'gpt-image-2.5-flare', name: 'gpt-image-2.5-flare', provider: 'openai' },
  { id: 'gpt-image-2.6-flare', name: 'gpt-image-2.6-flare', provider: 'openai' },
];

function reset() {
  $primaryProvider.set('openai'); $imageProviderOverride.set('');
  $modelCatalog.set({ openai: { text: TEXT, image: IMAGES } });
  $levelModels.set({}); $selectedImageModel.set('gpt-image-2.6-flare');
  $openaiApiKey.set('good-oa'); $openrouterApiKey.set('');
  $isValidatedOpenai.set(true); $isValidatedOpenrouter.set(false);
  $levelEnabled.set({ ...ALL_ON });
  $imagesEnabled.set(true); $decisionsEnabled.set(true); $decisionModel.set('luna');
  S.resetIntelligenceLevel();
}

beforeEach(() => { vi.clearAllMocks(); reset(); });

describe('SRS-20 AC-9: text levels on and off (FR-8)', () => {
  it('SRS-20 AC-9 FR-8.1: defaults are all four on and the start level is Low', () => {
    expect($levelEnabled.get()).toEqual(ALL_ON);
    expect($startLevel.get()).toBe('low');
    expect($intelligenceLevel.get()).toBe('low');
  });

  it('SRS-20 AC-9 FR-8.1, FR-8.2: levels turn off; the last one on is refused; junk is ignored', () => {
    expect(S.setLevelEnabled('ultra', false)).toBe(true);
    expect(S.setLevelEnabled('high', false)).toBe(true);
    expect(S.setLevelEnabled('medium', false)).toBe(true);
    expect($levelEnabled.get()).toEqual({ ultra: false, high: false, medium: false, low: true });
    expect(S.setLevelEnabled('low', false)).toBe(false);
    expect($levelEnabled.get().low).toBe(true);
    expect(S.setLevelEnabled('junk', false)).toBe(false);
    expect(S.setLevelEnabled('low', 'no')).toBe(false);
    expect(S.setLevelEnabled('ultra', false)).toBe(false); // no change
  });

  it('SRS-20 AC-9 FR-8.1: the model override of a level that is off is kept', () => {
    S.setLevelModel('high', 'gpt-6.1-terra');
    S.setLevelEnabled('high', false);
    expect($levelModels.get().high).toBe('gpt-6.1-terra');
    expect($levelModelIds.get().high).toBe('gpt-6.1-terra');
  });

  it('SRS-20 AC-9 FR-8.3: the picker follows the start level and the user\'s own pick', () => {
    S.setLevelEnabled('low', false);
    expect($intelligenceLevel.get()).toBe('medium');
    S.setLevelEnabled('low', true);
    expect($intelligenceLevel.get()).toBe('low');

    S.setIntelligenceLevel('high');
    S.setLevelEnabled('high', false);
    expect($intelligenceLevel.get()).toBe('low'); // the picked level went off: start level

    S.setIntelligenceLevel('high'); // refused: High is off
    expect($intelligenceLevel.get()).toBe('low');
    S.setLevelEnabled('high', true);
    S.setIntelligenceLevel('high');
    S.setLevelEnabled('low', false);
    expect($intelligenceLevel.get()).toBe('high'); // the user chose: stays

    S.resetIntelligenceLevel();
    expect($intelligenceLevel.get()).toBe('medium'); // start level (Low is off)
  });

  it('SRS-20 AC-9 FR-8.4: setIntelligenceLevel ignores a level that is off', () => {
    S.setLevelEnabled('ultra', false);
    S.setIntelligenceLevel('ultra');
    expect($intelligenceLevel.get()).toBe('low');
  });

  it('SRS-20 AC-9 FR-8.3, FR-8.6: during a turn a level switch does not move the picker; the end of the turn does', () => {
    S.setIntelligenceLevel('high');
    S.beginLevelTurn();
    S.setLevelEnabled('high', false);
    expect($intelligenceLevel.get()).toBe('high');
    S.resetIntelligenceLevel();
    expect($intelligenceLevel.get()).toBe('low');
    S.setLevelEnabled('low', false); // a new turn is not running: the picker moves again
    expect($intelligenceLevel.get()).toBe('medium');
  });

  it('SRS-20 AC-9 FR-8.5: getLevelModelId with an unknown level is the start level\'s model', () => {
    S.setLevelEnabled('low', false);
    expect(S.getLevelModelId('junk')).toBe($levelModelIds.get().medium);
    expect(S.getLevelModelId(S.getStartLevel())).toBe($levelModelIds.get().medium);
  });
});

describe('SRS-20 AC-10: Images and Decisions (FR-9)', () => {
  it('SRS-20 AC-10 FR-9.1: Images stays off through a key check', async () => {
    S.setImagesEnabled(false);
    expect(await S.checkProviderKey('openai')).toBe(true);
    expect($imagesEnabled.get()).toBe(false);
    expect($selectedImageModel.get()).not.toBe('');
  });

  it('SRS-20 AC-10 FR-9.1: Images stays off through a provider change, a key edit and an image override', async () => {
    S.setImagesEnabled(false);
    S.choosePrimaryProvider('openrouter');
    S.setProviderKey('openrouter', 'good-or');
    await S.checkProviderKey('openrouter');
    S.setImageProviderOverride('openai');
    await S.checkProviderKey('openai');
    expect($imagesEnabled.get()).toBe(false);
  });

  it('SRS-20 AC-10 FR-9.1: turning Images on fills an empty selection with the provider\'s default', () => {
    S.setImagesEnabled(false);
    $selectedImageModel.set('');
    S.setImagesEnabled(true);
    expect($imagesEnabled.get()).toBe(true);
    expect($selectedImageModel.get()).toBe('gpt-image-2.6-flare');
    S.setImagesEnabled('yes');
    expect($imagesEnabled.get()).toBe(true);
  });

  it('SRS-20 AC-10 FR-9.2: Decisions is on by default and does not change $isConnected', () => {
    expect($decisionsEnabled.get()).toBe(true);
    const before = $isConnected.get();
    S.setDecisionsEnabled(false);
    expect($decisionsEnabled.get()).toBe(false);
    expect($isConnected.get()).toBe(before);
    S.setDecisionsEnabled('x');
    expect($decisionsEnabled.get()).toBe(false);
  });

  it('SRS-20 AC-10 FR-9.4: Jev needs OpenRouter as the primary provider', () => {
    expect($decisionModel.get()).toBe('luna');
    S.setDecisionModel('jev');
    expect($decisionModel.get()).toBe('luna'); // OpenAI
    $primaryProvider.set('');
    S.setDecisionModel('jev');
    expect($decisionModel.get()).toBe('luna'); // none
    $primaryProvider.set('openai');
    $imageProviderOverride.set('openrouter');
    S.setDecisionModel('jev');
    expect($decisionModel.get()).toBe('luna'); // an image override does not count
    $imageProviderOverride.set('');
    $primaryProvider.set('openrouter');
    S.setDecisionModel('jev');
    expect($decisionModel.get()).toBe('jev');
    S.setDecisionModel('junk');
    expect($decisionModel.get()).toBe('jev');
  });

  it('SRS-20 AC-10 FR-9.4: another primary provider sets the choice back to Luna', () => {
    $primaryProvider.set('openrouter');
    S.setDecisionModel('jev');
    S.choosePrimaryProvider('openai');
    expect($decisionModel.get()).toBe('luna');
    $primaryProvider.set('openrouter');
    S.setDecisionModel('jev');
    $primaryProvider.set('openai'); // a direct write too
    expect($decisionModel.get()).toBe('luna');
  });
});

// persistentAtom reads storage properties, getItem reads the map: seed both, like a browser's Storage
const wipe = () => { localStorage.clear(); for (const k of Object.keys(localStorage)) delete localStorage[k]; };
const seed = (k, v) => { localStorage.setItem(k, v); localStorage[k] = v; };
const load = async () => { vi.resetModules(); return import('@/stores/settingsStore'); };
const catalog = JSON.stringify({ openai: { text: TEXT, image: IMAGES } });

describe('SRS-20 AC-9 / AC-10: at load', () => {
  beforeEach(wipe);

  it('SRS-20 AC-9 FR-8.3: a stored levelEnabled with Low off starts the picker at Medium; all off reads as all on', async () => {
    seed('levelEnabled', JSON.stringify({ low: false }));
    let s = await load();
    expect(s.$intelligenceLevel.get()).toBe('medium');
    wipe();
    seed('levelEnabled', JSON.stringify({ ultra: false, high: false, medium: false, low: false }));
    s = await load();
    expect(s.$levelEnabled.get()).toEqual(ALL_ON);
    expect(s.$intelligenceLevel.get()).toBe('low');
  });

  it('SRS-20 AC-10 FR-9.4: a stored Jev with OpenAI as provider loads as Luna', async () => {
    seed('decisionModel', 'jev');
    seed('aiPrimaryProvider', 'openai');
    const s = await load();
    expect(s.$decisionModel.get()).toBe('luna');
  });

  it('SRS-20 AC-10 FR-11.6: an old "off" (empty selection, image models listed) becomes the switch off with the default kept', async () => {
    seed('aiPrimaryProvider', 'openai');
    seed('aiModelCatalog', catalog);
    seed('selectedImageModel', '');
    const s = await load();
    expect(s.$imagesEnabled.get()).toBe(false);
    expect(s.$selectedImageModel.get()).toBe('gpt-image-2.6-flare');
    expect(localStorage.getItem('imagesEnabled')).toBe('false');
  });

  it('SRS-20 AC-10 FR-11.6: a selection present, or a fresh install, gives on and writes the key; a second load never turns it off', async () => {
    seed('aiPrimaryProvider', 'openai');
    seed('aiModelCatalog', catalog);
    seed('selectedImageModel', 'gpt-image-2.5-flare');
    let s = await load();
    expect(s.$imagesEnabled.get()).toBe(true);
    expect(localStorage.getItem('imagesEnabled')).toBe('true');

    wipe();
    s = await load(); // fresh install
    expect(s.$imagesEnabled.get()).toBe(true);
    expect(localStorage.getItem('imagesEnabled')).toBe('true');

    // later the selection is empty with images listed: the key exists, so this is not migrated again
    seed('aiPrimaryProvider', 'openai');
    seed('aiModelCatalog', catalog);
    seed('selectedImageModel', '');
    s = await load();
    expect(s.$imagesEnabled.get()).toBe(true);
    expect(s.$selectedImageModel.get()).toBe('');
  });

  it('SRS-20 AC-10 FR-11.6: an existing imagesEnabled key is not touched', async () => {
    seed('aiPrimaryProvider', 'openai');
    seed('aiModelCatalog', catalog);
    seed('selectedImageModel', '');
    seed('imagesEnabled', 'true');
    const s = await load();
    expect(s.$imagesEnabled.get()).toBe(true);
    expect(localStorage.getItem('imagesEnabled')).toBe('true');
    expect(s.$selectedImageModel.get()).toBe('');
  });
});
