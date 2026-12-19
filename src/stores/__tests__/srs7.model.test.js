// SRS-7 AC-7: the actions of specs/quint/srs7_intelligence_levels.qnt run on the real code, with
// the model's invariants checked after every step.
// Real: settingsStore (catalog, overrides, level, resolution), aiSetupLogic, the turn model store,
// and agentsStore.modelIdForCall (how each call picks its model). The picker's "disabled during a
// turn" (G_LOCK) is a UI guard, applied here as the UI applies it.
import { describe, it, expect, vi } from 'vitest'

vi.mock('@/assets/agents/agents', () => ({ agents: [] }))
vi.mock('@/assets/tools/agentsTools', () => ({ AGENT_TOOL_IDS: [], COMMON_AGENT_INSTRUCTIONS: '' }))
vi.mock('@/stores/userAgentsStore', async () => {
  const { atom } = await import('nanostores')
  return { $userAgents: atom([]) }
})
vi.mock('@/stores/toolsStore', () => ({ getToolsByIds: () => [] }))
vi.mock('@/utils/modelUtils', () => ({ createModelInstance: vi.fn() }))

const settings = await import('@/stores/settingsStore')
const { modelIdForCall } = await import('@/stores/agentsStore')
const { setTurnModelId, getTurnModelId } = await import('@/stores/streamingMessageStore')
const { LEVELS, TIERS, LEVEL_INFO, defaultModelForLevel } = await import('@/stores/aiSetupLogic')

// The model's five models: the four tiers (model i = tier i) and one other.
const TIER_IDS = ['gpt-6-luna', 'gpt-6.1-terra', 'gpt-6.3-sol', 'gpt-6.3-astra']
const MODELS = [...TIER_IDS, 'gpt-5.5']
const rank = (id) => TIER_IDS.indexOf(id) // -1 for the other model
const levelRank = (level) => TIERS.indexOf(LEVEL_INFO[level].tier)

const rng = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648)

function setCatalog(ids) {
  settings.$modelCatalog.set({ openai: { text: ids.map((id) => ({ id, name: id, provider: 'openai' })), image: [] } })
}

describe('SRS-7 AC-7: model-based test against the Quint invariants', () => {
  it('AC-7: 1000 random sequences of 30 actions keep all_inv', () => {
    let violations = 0
    let fallbacks = 0
    let midTurnChanges = 0
    for (let run = 0; run < 1000; run++) {
      const r = rng(run + 7)
      const pick = (xs) => xs[Math.floor(r() * xs.length)]
      const subset = () => {
        const s = MODELS.filter(() => r() < 0.5)
        return s.length ? s : [pick(MODELS)]
      }
      settings.$primaryProvider.set('openai'); settings.$openaiApiKey.set('k'); settings.$isValidatedOpenai.set(true)
      setCatalog(subset())
      settings.$levelModels.set({})
      settings.resetIntelligenceLevel()
      setTurnModelId('')
      let busy = false
      let turnModel = ''
      let callModels = []
      let levelAtSend = ''
      let choseSinceTurn = false

      for (let step = 0; step < 30; step++) {
        const a = Math.floor(r() * 7)
        if (a === 0) setCatalog(subset())                                    // refetch
        else if (a === 1) settings.setLevelModel(pick(LEVELS), pick([...MODELS, 'junk'])) // setOverride
        else if (a === 2) settings.setLevelModel(pick(LEVELS), '')          // clearOverride
        else if (a === 3 && !busy) { settings.setIntelligenceLevel(pick(LEVELS)); choseSinceTurn = true } // selectLevel
        else if (a === 4 && !busy) {                                         // send (conversationActionsStore)
          levelAtSend = settings.$intelligenceLevel.get()
          turnModel = settings.getLevelModelId(levelAtSend)
          setTurnModelId(turnModel)
          callModels = [modelIdForCall({ modelId: turnModel })]
          busy = true
        } else if (a === 5 && busy) {                                        // subCall: with the context, or the turn fallback
          callModels.push(pick([modelIdForCall({ modelId: turnModel }), modelIdForCall(undefined)]))
          if (settings.getLevelModelId(levelAtSend) !== turnModel) midTurnChanges++
        } else if (a === 6 && busy) {                                        // finish
          setTurnModelId(''); settings.resetIntelligenceLevel()
          busy = false; callModels = []; choseSinceTurn = false
        }

        const catalog = settings.$availableModels.get().map((m) => m.id)
        const resolved = settings.$levelModelIds.get()
        const defaults = Object.fromEntries(LEVELS.map((l) => [l, defaultModelForLevel('openai', l, settings.$availableModels.get())]))
        const ok = [
          LEVELS.every((l) => catalog.includes(resolved[l])),                                              // inv_resolvedInCatalog
          LEVELS.every((l) => !catalog.includes(TIER_IDS[levelRank(l)]) || defaults[l] === TIER_IDS[levelRank(l)]), // inv_defaultExact
          LEVELS.every((a1) => LEVELS.every((b) => levelRank(a1) > levelRank(b) || rank(defaults[a1]) <= rank(defaults[b]))), // inv_defaultMonotone
          !busy || callModels.every((m) => m === turnModel),                                              // inv_turnUsesOneModel
          !busy || settings.$intelligenceLevel.get() === levelAtSend,                                     // inv_pickerMatchesTurn
          busy || choseSinceTurn || settings.$intelligenceLevel.get() === 'low',                          // inv_lowUnlessChosen
          busy || getTurnModelId() === '',
        ]
        if (ok.includes(false)) violations++
        if (LEVELS.some((l) => !catalog.includes(TIER_IDS[levelRank(l)]) && catalog.some((id) => rank(id) >= 0))) fallbacks++
      }
    }
    expect(violations).toBe(0)
    // The interesting states were reached (as the Quint witnesses show for the model).
    expect(fallbacks).toBeGreaterThan(0)
    expect(midTurnChanges).toBeGreaterThan(0)
  }, 60000)
})
