import { useMemo } from 'react'
import { useStore } from '@nanostores/react'
import {
  $userSkills,
  $skillOn,
  $skillAgents,
  $skillLoadFailures,
  $fileSkillApprovals,
  personalSkillsForResolver,
} from '@/stores/skillsStore'
import { $fileSkills } from '@/stores/fileSkillsStore'
import { $combinedAgents } from '@/stores/agentsStore'
import { builtinSkillHeaders, getLoadedBuiltin } from '@/skills/builtinSkills'
import { skillsOverview } from '@/skills/overview'

/** SRS-8 FR-3.1, FR-4.2: what the Skills tab and the agents' skill checklists show. */
export default function useSkillsOverview() {
  const userSkills = useStore($userSkills)
  const on = useStore($skillOn)
  const skillAgents = useStore($skillAgents)
  const loadFailures = useStore($skillLoadFailures)
  const fileState = useStore($fileSkills)
  const allApprovals = useStore($fileSkillApprovals)
  const combinedAgents = useStore($combinedAgents)

  const agents = useMemo(() => combinedAgents.map((a) => ({ id: a.id, name: a.name ?? a.id })), [combinedAgents])
  const overview = useMemo(
    () =>
      skillsOverview({
        builtin: builtinSkillHeaders(),
        personal: personalSkillsForResolver(userSkills),
        file: fileState.skills,
        on,
        skillAgents,
        approvals: (fileState.fileId && allApprovals[fileState.fileId]) || {},
        agents,
        loadFailures,
        getBuiltin: getLoadedBuiltin,
      }),
    [userSkills, fileState, on, skillAgents, allApprovals, agents, loadFailures]
  )
  return { overview, agents, userSkills, fileState }
}
