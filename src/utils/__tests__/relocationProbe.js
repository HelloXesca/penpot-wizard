// What a user and an agent meet, as values that can be compared with those of develop.
import { agents } from '@/assets/agents/agents'
import { $combinedAgents, buildAgentRuntime, withSkillTools } from '@/stores/agentsStore'
import { $userSelectableTools, initializeTools } from '@/stores/toolsStore'
import { builtinSkillHeaders, loadBuiltinSkill } from '@/skills/builtinSkills'
import { requestSize } from '@/utils/requestSize'
import { runHealth } from '@/utils/health/rules'
import { buildReport, reportForAgent } from '@/utils/health/report'
import { groupFindings, groupView } from '@/utils/findingGroups'
import { OUTSIDE_HOME } from '@/assets/healthTexts'
import { outsideMany } from '@/stores/dsToolHooks'
import { comp, ds, plainFive } from '@/utils/health/__tests__/healthFixtures'

export function fnv(text) {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193)
  return (h >>> 0).toString(16).padStart(8, '0')
}

const FULL = { names: true, tokens: true, extras: true, errors: true, places: { done: 8, total: 8, layers: 40, capped: false }, changed: false }

function report() {
  // one in a screen, one on another page, and a file whose screens hold most of them
  const data = ds({
    components: [...plainFive(), comp('x', 'Button / Primary', { top: 'screen' }), comp('y', 'Button / Ghost', { top: 'p2' })],
    stored: '{"v":1,"home":{"pageId":"p1","boardId":"home"}}',
  })
  const findings = runHealth(data)
  const built = buildReport({ ds: data, findings, read: FULL })
  const h1 = findings.filter((f) => f.rule === 'H-1')
  return {
    fixes: h1.map((f) => f.fix.text),
    groups: groupFindings(h1).map((g) => (g.findings ? groupView(g).fix : g.fix?.text)),
    mixed: !!built.mixed,
    agent: fnv(reportForAgent(built)),
  }
}

export async function probe() {
  await initializeTools()
  const requests = {}
  for (const agent of agents) {
    const { tools, instructions } = buildAgentRuntime(agent, { engineAvailable: true })
    const all = withSkillTools(tools)
    requests[agent.id] = {
      tools: Object.keys(all).sort().join(' '),
      size: requestSize({ instructions, tools: all }),
      text: fnv(instructions + Object.keys(all).sort().map((id) => `${id}\n${all[id].description}`).join('\n')),
    }
  }
  const audit = await loadBuiltinSkill('builtin:design-system-audit')
  return {
    requests,
    listed: Object.fromEntries($combinedAgents.get().map((a) => [a.id, (a.toolIds || []).join(' ')])),
    toolsList: fnv($userSelectableTools.get().map((t) => `${t.id}\n${t.description}`).join('\n')),
    skills: builtinSkillHeaders().map((s) => `${s.name} ${s.hash} ${fnv(s.body)}`),
    audit: fnv(audit.files ? JSON.stringify(audit.files) : audit.body),
    health: { outside: OUTSIDE_HOME, many: outsideMany(2), ...report() },
  }
}
