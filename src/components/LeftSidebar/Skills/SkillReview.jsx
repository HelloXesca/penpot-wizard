import { useEffect, useMemo, useRef, useState } from 'react'
import { prepareSkill, addSkill, updateSkill, approveFileSkill, setSkillOn } from '@/stores/skillsStore'
import { reviewHighlights, markInvisible } from '@/skills/text'
import { formatSize } from '@/skills/overview'
import SafeMarkdown from '@/components/Chat/ChatMessages/SafeMarkdown'
import AgentChecklist from './AgentChecklist'
import styles from './Skills.module.css'

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

function highlightSummary(h) {
  const parts = []
  if (h.htmlComments.length) parts.push(plural(h.htmlComments.length, 'HTML comment', 'HTML comments'))
  if (h.htmlTags.length) parts.push(plural(h.htmlTags.length, 'HTML tag', 'HTML tags'))
  if (h.urls.length) parts.push(plural(h.urls.length, 'link', 'links'))
  if (h.invisible.length) parts.push(plural(h.invisible.length, 'invisible character', 'invisible characters'))
  return parts
}

/**
 * SRS-8 FR-8.3, FR-3.3, FR-5.4: every file's raw text, highlights, and saving (or approving) at
 * the hash computed from what is shown here.
 * @param {{ mode?: 'save'|'approve', files: Record<string,string>, editingId?: string,
 *           editingScope?: 'personal'|'file', expectedRaw?: string, fileAvailable?: boolean,
 *           approveSkill?: object, fileId?: string, ignored?: string[], agents: object[],
 *           defaultAgents: string[], listedCount: object, onBack: () => void,
 *           onDone: (r:object) => void }} props
 */
export default function SkillReview({
  mode = 'save',
  files,
  editingId,
  editingScope = 'personal',
  expectedRaw,
  fileAvailable = false,
  approveSkill,
  fileId,
  ignored = [],
  agents,
  defaultAgents,
  listedCount,
  onBack,
  onDone,
}) {
  const approving = mode === 'approve'
  // SRS-8 FR-3: the control that opened this screen is gone, so the focus moves to the title
  const titleRef = useRef(null)
  useEffect(() => titleRef.current?.focus(), [])
  const [saveTo, setSaveTo] = useState(fileAvailable ? 'file' : 'personal')
  const [offerPersonal, setOfferPersonal] = useState(false)
  const [prepared, setPrepared] = useState(null)
  const [selected, setSelected] = useState('SKILL.md')
  const [view, setView] = useState('raw')
  const [useWith, setUseWith] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let live = true
    setPrepared(null)
    prepareSkill(files, { scope: approving || editingScope === 'file' ? 'file' : 'personal' }).then((p) => live && setPrepared(p))
    return () => { live = false }
  }, [files, approving, editingScope])

  useEffect(() => {
    if (!fileAvailable && saveTo === 'file') setSaveTo('personal')
  }, [fileAvailable, saveTo])

  const paths = useMemo(() => Object.keys(files).sort((a, b) => (a === 'SKILL.md' ? -1 : b === 'SKILL.md' ? 1 : a < b ? -1 : 1)), [files])
  const highlights = useMemo(() => Object.fromEntries(paths.map((p) => [p, reviewHighlights(files[p])])), [paths, files])
  const total = useMemo(() => {
    const sum = { htmlComments: [], htmlTags: [], urls: [], invisible: [] }
    for (const h of Object.values(highlights)) for (const k of Object.keys(sum)) sum[k] = sum[k].concat(h[k])
    return sum
  }, [highlights])

  const parsed = prepared?.parsed
  const suggested = parsed?.skill?.suggestedAgents?.filter((id) => agents.some((a) => a.id === id)) ?? []
  const agentsValue = useWith ?? (suggested.length ? suggested : defaultAgents)
  const errors = parsed?.errors ?? []
  const canSave = !!prepared?.ok && !saving

  const save = async (scope = saveTo) => {
    setSaving(true)
    setError('')
    setOfferPersonal(false)
    const r = editingId
      ? await updateSkill(editingId, files, { reviewedHash: prepared.hash, expectedRaw })
      : await addSkill(files, { scope, agents: agentsValue, reviewedHash: prepared.hash })
    setSaving(false)
    if (r.ok) onDone({ ...r, scope: editingId ? editingScope : scope })
    else {
      setError(r.error)
      setOfferPersonal(!!r.offerPersonal && !editingId && scope === 'file')
    }
  }

  // FR-5.4: approve exactly what is shown, or not now, or turn the skill off.
  const approve = () => {
    const r = approveFileSkill(fileId, approveSkill.id, prepared.hash)
    if (r.ok) onDone({ message: `\`${approveSkill.name}\` is approved. Agents use it from your next message.` })
    else setError(r.error)
  }
  const turnOff = () => {
    const r = setSkillOn(approveSkill.id, false)
    if (r.ok) onDone({ message: `\`${approveSkill.name}\` is off.` })
    else setError(r.error)
  }
  const savedBy = approveSkill?.hint?.updatedBy

  const lineMarks = useMemo(() => {
    const h = highlights[selected]
    const marks = new Set()
    if (h) for (const k of ['htmlComments', 'htmlTags', 'urls', 'invisible']) for (const x of h[k]) marks.add(x.line)
    return marks
  }, [highlights, selected])

  const summary = highlightSummary(total)

  return (
    <section data-keeps-escape className={styles.review} aria-label="Review skill">
      <h3 ref={titleRef} tabIndex={-1} className={styles.title}>
        {approving ? `Review this file's skill \`${approveSkill.name}\`` : editingId ? 'Review your changes' : 'Review the skill'}
      </h3>
      <p className={styles.hint}>
        A skill can steer an agent to do anything the agent can do. Read every file before you{' '}
        {approving ? 'use it' : 'add it'}.
      </p>
      {approving && savedBy && (
        <p className={styles.meta}>
          Saved by {savedBy}
          {approveSkill.hint.updatedAt ? ` on ${new Date(approveSkill.hint.updatedAt).toLocaleString()}` : ''} (as recorded in the file)
        </p>
      )}

      {!prepared && <p role="status">Checking the skill…</p>}
      {errors.length > 0 && (
        <div role="alert" className={styles.errorBox}>
          <strong>Fix these before adding the skill:</strong>
          <ul>{errors.map((e) => <li key={e}>{e}</li>)}</ul>
        </div>
      )}
      {parsed?.warnings?.length > 0 && (
        <div className={styles.warnBox}>
          <ul>{parsed.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        </div>
      )}
      {(parsed?.skipped?.length > 0 || ignored.length > 0) && (
        <div className={styles.warnBox}>
          {parsed?.skipped?.length > 0 && (
            <p>Left out: {parsed.skipped.map((s) => s.path).join(', ')}. {parsed.skipped[0].reason}</p>
          )}
          {ignored.length > 0 && <p>Ignored (outside the skill folder): {ignored.join(', ')}</p>}
        </div>
      )}
      {summary.length > 0 && (
        <div className={styles.warnBox} role="note">
          This skill has {summary.join(', ')}. They are marked in the files below; check what they do.
        </div>
      )}

      <div className={styles.fileList} role="list" aria-label="Files">
        {paths.map((p) => {
          const h = highlights[p]
          const flagged = highlightSummary(h).length > 0
          return (
            <button
              key={p}
              role="listitem"
              type="button"
              className={`${styles.fileButton} ${p === selected ? styles.selected : ''}`}
              aria-current={p === selected ? 'true' : undefined}
              onClick={() => setSelected(p)}
            >
              <span>{p}</span>
              <span className={styles.meta}>
                {formatSize(files[p].length)}
                {flagged && <span className={styles.flag}> · has highlights</span>}
              </span>
            </button>
          )
        })}
      </div>

      {selected === 'SKILL.md' && (
        <div className={styles.viewToggle} role="group" aria-label="SKILL.md view">
          <button type="button" aria-pressed={view === 'raw'} onClick={() => setView('raw')}>Raw text</button>
          <button type="button" aria-pressed={view === 'preview'} onClick={() => setView('preview')}>Preview</button>
        </div>
      )}
      {selected === 'SKILL.md' && view === 'preview' ? (
        <div className={styles.preview}><SafeMarkdown>{parsed?.skill?.body ?? files['SKILL.md']}</SafeMarkdown></div>
      ) : (
        <pre className={styles.raw} aria-label={`Raw text of ${selected}`} tabIndex={0}>
          {String(files[selected] ?? '').split('\n').map((line, i) => (
            <div key={i} className={lineMarks.has(i + 1) ? styles.markedLine : undefined}>
              <span className={styles.lineNo} aria-hidden="true">{i + 1}</span>
              {markInvisible(line)}
            </div>
          ))}
        </pre>
      )}

      {!approving && !editingId && (
        <fieldset className={styles.checklist}>
          <legend className={styles.legend}>Save to</legend>
          <label className={styles.checkItem}>
            <input
              type="radio"
              name="skill-save-to"
              value="file"
              checked={saveTo === 'file'}
              disabled={!fileAvailable}
              onChange={() => setSaveTo('file')}
            />{' '}
            This file {fileAvailable ? '(everyone who can open it)' : '(no file open)'}
          </label>
          <label className={styles.checkItem}>
            <input type="radio" name="skill-save-to" value="personal" checked={saveTo === 'personal'} onChange={() => setSaveTo('personal')} />{' '}
            Personal (this browser)
          </label>
        </fieldset>
      )}
      {!approving && editingId && (
        <p className={styles.meta}>Saved to {editingScope === 'file' ? 'this file' : 'this browser'}.</p>
      )}

      {!approving && !editingId && (
        <AgentChecklist
          idPrefix="review-agent"
          legend="Use with"
          agents={agents}
          value={agentsValue}
          onChange={setUseWith}
          listedCount={listedCount}
        />
      )}

      {error && <p role="alert" className={styles.errorText}>{error}</p>}
      {approving ? (
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={approve} disabled={!prepared?.ok}>
            Use this version
          </button>
          <button type="button" className={styles.secondary} onClick={onBack}>Not now</button>
          <button type="button" className={styles.secondary} onClick={turnOff}>Turn off</button>
        </div>
      ) : (
        <div className={styles.actions}>
          <button type="button" className={styles.primary} onClick={() => save()} disabled={!canSave}>
            {editingId ? 'Save changes' : 'Add skill'}
          </button>
          {offerPersonal && (
            <button type="button" className={styles.secondary} onClick={() => save('personal')} disabled={!canSave}>
              Save as personal
            </button>
          )}
          <button type="button" className={styles.secondary} onClick={onBack}>Back to editor</button>
        </div>
      )}
    </section>
  )
}
