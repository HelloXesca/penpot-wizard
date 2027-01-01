// E2E-only (spike 6.17): variants of the Drawers of build-screens, until the panel is loaded again. Reached through
// `trial { op: 'panel-screens-variant', t1?: 'off'|'rules'|'tools', t2?: boolean }`. Users never get these texts.
import { $combinedAgents } from '@/stores/agentsStore'
import { DRAWER_RULES, BUILD_SCREENS_AGENT_IDS } from '@/utils/screenBuild'
import { relocationBuilt, setRelocationBuilt } from '@/utils/relocationSwitch.js'

export const T1_RULES = [
  'Review in one round only; this replaces the review step of your workflow. Run check-layout on your board, look at it once with render-preview, repair what is wrong in one script, then run check-layout again.',
  'Go on after that only while check-layout reports errors. Do not call beauty-check, look-at or dismiss-suggestion, and leave the suggestions that check-layout lists as they are.',
]
export const T2_RULE = 'Scripts of all Drawers run one after another, so a script can wait for its turn. Draw the whole screen in one complete script: this replaces the rules about small scripts and one section at a time. Use another script only to repair. In a script a colour has 6 hex digits ("#ffffff"), never 8 (set the opacity of the fill instead), and a fill is never an empty object.'
export const T1B_TOOLS = ['beauty-check', 'dismiss-suggestion']

const SHIPPED_RULES = [...DRAWER_RULES]
// the object the agents are built from, not the file's definition
let shippedTools
let t1 = 'off'
let t2 = false

export const screenVariant = () => ({ on: BUILD_SCREENS_AGENT_IDS.length > 0, t1, t2 })

export function panelScreensVariant(args = {}) {
  if (args.t1 !== undefined && !['off', 'rules', 'tools'].includes(args.t1)) return { error: 't1 is off, rules or tools' }
  t1 = args.t1 ?? t1
  t2 = args.t2 === undefined ? t2 : args.t2 === true
  const rules = SHIPPED_RULES.map((r) => (t2 && r.startsWith('Scripts of all Drawers') ? T2_RULE : r))
  // before the last rule, which asks for the report
  if (t1 !== 'off') rules.splice(-1, 0, ...T1_RULES)
  DRAWER_RULES.splice(0, Infinity, ...rules)
  const drawer = $combinedAgents.get().find((a) => a.id === 'drawer')
  shippedTools ??= drawer.toolIds
  drawer.toolIds = t1 === 'tools' ? shippedTools.filter((id) => !T1B_TOOLS.includes(id)) : shippedTools
  // agents are made once: this rebuilds them and leaves relocation as it is
  setRelocationBuilt(relocationBuilt())
  return { ...screenVariant(), rules: DRAWER_RULES.length, drawerTools: drawer.toolIds.filter((id) => T1B_TOOLS.includes(id)) }
}
