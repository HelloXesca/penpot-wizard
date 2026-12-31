import { useEffect, useRef, useState } from 'react'
import { useStore } from '@nanostores/react'
import { PlusIcon } from '@heroicons/react/24/outline'
import {
  setSkillOn,
  setSkillAgents,
  deleteSkill,
  personalSkillsForResolver,
  personalSpaceUsed,
  copyName,
  renameSkillMd,
  PERSONAL_LIMIT,
} from '@/stores/skillsStore'
import { readFileSkills, fileSkillById } from '@/stores/fileSkillsStore'
import { FILE_LIMIT, FILE_MAX_SKILLS, fileSpaceUsed } from '@/skills/fileSkills'
import { $activeAgent } from '@/stores/agentsStore'
import { loadBuiltinSkill } from '@/skills/builtinSkills'
import { formatSize, SKILL_TEMPLATE } from '@/skills/overview'
import useSkillsOverview from './useSkillsOverview'
import AgentChecklist from './AgentChecklist'
import SkillEditor from './SkillEditor'
import SkillReview from './SkillReview'
import styles from './Skills.module.css'

function download(path, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = path.replaceAll('/', '_')
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

async function filesOf(row, userSkills) {
  if (row.scope === 'personal') return userSkills.find((s) => s.id === row.id)?.files ?? {}
  if (row.scope === 'file') return fileSkillById(row.id)?.files ?? {}
  return (await loadBuiltinSkill(row.id)).files
}

function SkillRow({ row, agents, listedCount, onEdit, onDuplicate, onExport, onReview, onDeleted }) {
  const [open, setOpen] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const deleteButton = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const agentNames = row.agents.map((id) => agents.find((a) => a.id === id)?.name ?? id)
  const switchId = `skill-on-${row.id}`
  const run = (r) => setError(r && !r.ok ? r.error : '')
  const canCopy = !row.incomplete

  const remove = async () => {
    setBusy(true)
    const r = await deleteSkill(row.id)
    setBusy(false)
    setConfirming(false)
    run(r)
    if (!r || r.ok) onDeleted(row.name)
  }

  // Escape closes the question only
  const onConfirmKeyDown = (e) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    setConfirming(false)
    deleteButton.current?.focus()
  }

  return (
    <li className={styles.skillRow}>
      <div className={styles.rowHead}>
        <div className={styles.rowText}>
          <span className={styles.skillName}>{row.name}</span>
          <span className={styles.summary}>{row.summary}</span>
        </div>
        <label className={styles.switch} htmlFor={switchId}>
          <input
            id={switchId}
            type="checkbox"
            role="switch"
            checked={row.on}
            aria-label={`Use ${row.name}`}
            onChange={(e) => run(setSkillOn(row.id, e.target.checked))}
          />
          <span>{row.on ? 'On' : 'Off'}</span>
        </label>
      </div>
      <div className={styles.meta}>
        {row.userOnly ? 'Only with /' + row.name : agentNames.length ? `Used by ${agentNames.join(', ')}` : 'Not assigned'}
        {row.fileCount != null && ` · ${row.fileCount} ${row.fileCount === 1 ? 'file' : 'files'}, ${formatSize(row.size)}`}
      </div>
      {row.notices.map((n) => (
        <p key={n} className={styles.notice}>{n}</p>
      ))}
      {error && <p role="alert" className={styles.errorText}>{error}</p>}

      <div className={styles.rowActions}>
        {row.needsReview && (
          <button type="button" className={styles.link} onClick={() => onReview(row)}>Review</button>
        )}
        <button type="button" className={styles.link} aria-expanded={open} onClick={() => setOpen(!open)}>
          Agents
        </button>
        {row.editable && !row.incomplete && <button type="button" className={styles.link} onClick={() => onEdit(row)}>Edit</button>}
        {canCopy && <button type="button" className={styles.link} onClick={() => onDuplicate(row)}>Duplicate</button>}
        {canCopy && <button type="button" className={styles.link} onClick={() => onExport(row)}>Export</button>}
        {row.editable && (
          <button type="button" ref={deleteButton} className={styles.link} onClick={() => setConfirming(true)}>Delete</button>
        )}
      </div>

      {confirming && (
        <div className={styles.confirm} role="alertdialog" aria-label={`Delete ${row.name}`} onKeyDown={onConfirmKeyDown}>
          <p>
            Delete `{row.name}`? Agents stop using it from your next message.
            {row.scope === 'file' && ' It is removed from this file for everyone.'}
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.danger} onClick={remove} disabled={busy}>
              Delete
            </button>
            <button type="button" className={styles.secondary} onClick={() => setConfirming(false)} autoFocus>
              Cancel
            </button>
          </div>
        </div>
      )}

      {open && (
        <AgentChecklist
          idPrefix={`row-${row.id}`}
          legend={`Agents that use ${row.name}`}
          agents={agents}
          value={row.agents}
          listedCount={listedCount}
          onChange={(ids) => run(setSkillAgents(row.id, ids))}
        />
      )}
    </li>
  )
}

function FileGroupHint({ fileState }) {
  if (fileState.status === 'no-file') {
    return <p className={styles.hint}>Open a Penpot file to share skills with everyone who can edit it.</p>
  }
  if (fileState.status === 'unknown') {
    return <p className={styles.hint} role="status">{fileState.error ? `Couldn't read this file's skills: ${fileState.error}` : "Reading this file's skills…"}</p>
  }
  const used = fileSpaceUsed(fileState.skills)
  return (
    <>
      <p className={styles.hint}>
        Saved in {fileState.fileName ? `“${fileState.fileName}”` : 'this file'} for everyone who can open it. {used.count} of {FILE_MAX_SKILLS} skills,{' '}
        {used.chars.toLocaleString('en-US')} of {FILE_LIMIT.toLocaleString('en-US')} characters used. A downloaded .penpot file does not include them.
      </p>
      {fileState.error && <p className={styles.notice}>Couldn&apos;t read this file&apos;s skills just now: {fileState.error}</p>}
    </>
  )
}

/** SRS-8 FR-3: the Skills tab. */
export default function Skills() {
  const { overview, agents, userSkills, fileState } = useSkillsOverview()
  const activeAgent = useStore($activeAgent)
  const [screen, setScreen] = useState({ mode: 'list' })
  const [message, setMessage] = useState('')

  // FR-5.2: read the file's skills when the tab opens.
  useEffect(() => {
    readFileSkills()
  }, [])

  // SRS-8 FR-3: the clicked control goes away with its screen or row, so the focus is moved: to the title of the
  // next screen (SkillEditor, SkillReview), or back in the list to the status text, else "New skill"
  const statusRef = useRef(null)
  const newRef = useRef(null)
  const wantsFocus = useRef(false)
  useEffect(() => {
    if (!wantsFocus.current || screen.mode !== 'list') return
    wantsFocus.current = false
    const status = statusRef.current
    ;(status ?? newRef.current)?.focus()
    status?.scrollIntoView?.({ block: 'nearest' })
  })
  const toList = () => {
    wantsFocus.current = true
    setScreen({ mode: 'list' })
  }
  const onDeleted = (name) => {
    wantsFocus.current = true
    setMessage(`Deleted ${name}`)
  }

  const fileAvailable = fileState.status === 'ready'

  const takenNames = () =>
    new Set([...personalSkillsForResolver(userSkills), ...fileState.skills].map((s) => s.name))

  const onDuplicate = async (row) => {
    try {
      const files = { ...(await filesOf(row, userSkills)) }
      files['SKILL.md'] = renameSkillMd(files['SKILL.md'], copyName(row.name, takenNames()))
      setScreen({ mode: 'review', files, origin: 'duplicate' })
    } catch (e) {
      setMessage(`Couldn't duplicate ${row.name}: ${e.message}`)
    }
  }
  const onExport = async (row) => {
    try {
      const files = await filesOf(row, userSkills)
      for (const [path, text] of Object.entries(files)) download(`${row.name}/${path}`, text)
    } catch (e) {
      setMessage(`Couldn't export ${row.name}: ${e.message}`)
    }
  }
  const onEdit = (row) => {
    if (row.scope === 'file') {
      const s = fileSkillById(row.id)
      if (s?.files) setScreen({ mode: 'editor', files: s.files, editingId: s.id, editingScope: 'file', expectedRaw: s.raw })
      return
    }
    const s = userSkills.find((x) => x.id === row.id)
    if (s) setScreen({ mode: 'editor', files: s.files, editingId: s.id, editingScope: 'personal' })
  }
  const onReview = (row) => {
    const s = fileSkillById(row.id)
    if (s?.files) setScreen({ mode: 'approve', skill: s })
  }

  if (screen.mode === 'editor') {
    return (
      <SkillEditor
        initialFiles={screen.files}
        editing={!!screen.editingId}
        onCancel={toList}
        onReview={(files, ignored) => setScreen({ ...screen, mode: 'review', files, ignored })}
      />
    )
  }
  if (screen.mode === 'review') {
    return (
      <SkillReview
        files={screen.files}
        editingId={screen.editingId}
        editingScope={screen.editingScope}
        expectedRaw={screen.expectedRaw}
        fileAvailable={fileAvailable}
        ignored={screen.ignored}
        agents={agents}
        defaultAgents={activeAgent ? [activeAgent] : []}
        listedCount={overview.listedCount}
        onBack={() => setScreen({ ...screen, mode: 'editor' })}
        onDone={(r) => {
          const where = r?.scope === 'file' ? ' It is saved in this file.' : ''
          setMessage(
            (screen.editingId ? 'Saved. Agents use the new version from your next message.' : 'Skill added. Agents use it from your next message.') + where
          )
          toList()
        }}
      />
    )
  }
  if (screen.mode === 'approve') {
    return (
      <SkillReview
        mode="approve"
        files={screen.skill.files}
        approveSkill={screen.skill}
        fileId={fileState.fileId}
        agents={agents}
        defaultAgents={[]}
        listedCount={overview.listedCount}
        onBack={toList}
        onDone={(r) => {
          setMessage(r?.message ?? '')
          toList()
        }}
      />
    )
  }

  const used = personalSpaceUsed()
  return (
    <div className={styles.skillsContainer}>
      <div className={styles.actions}>
        <button type="button" ref={newRef} className={styles.createButton} onClick={() => setScreen({ mode: 'editor', files: { 'SKILL.md': SKILL_TEMPLATE } })}>
          <PlusIcon className={styles.plusIcon} aria-hidden="true" /> New skill
        </button>
      </div>
      <p className={styles.hint}>
        Skills are guides your agents read when a task matches. Type / in the chat to use one directly.
      </p>
      {message && <p role="status" ref={statusRef} tabIndex={-1} className={styles.statusText}>{message}</p>}

      {overview.groups.map((g) => (
        <section key={g.scope} className={styles.group} aria-labelledby={`skills-group-${g.scope}`}>
          <h3 id={`skills-group-${g.scope}`} className={styles.groupTitle}>{g.label}</h3>
          {g.scope === 'file' && <FileGroupHint fileState={fileState} />}
          {g.scope === 'personal' && (
            <p className={styles.hint}>
              Saved in this browser. {used.toLocaleString('en-US')} of {PERSONAL_LIMIT.toLocaleString('en-US')} characters used.
            </p>
          )}
          {g.rows.length === 0 && g.scope === 'personal' && <p className={styles.empty}>No personal skills yet.</p>}
          {g.rows.length === 0 && g.scope === 'file' && fileAvailable && <p className={styles.empty}>No skills in this file yet.</p>}
          {g.rows.length > 0 && (
            <ul className={styles.list}>
              {g.rows.map((row) => (
                <SkillRow
                  key={row.id}
                  row={row}
                  agents={agents}
                  listedCount={overview.listedCount}
                  onEdit={onEdit}
                  onDuplicate={onDuplicate}
                  onExport={onExport}
                  onReview={onReview}
                  onDeleted={onDeleted}
                />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  )
}
