import { useEffect, useRef, useState } from 'react'
import { filesFromImport, readableOnImport } from '@/skills/overview'
import styles from './Skills.module.css'

async function readEntries(fileList, useRelativePath) {
  const out = []
  for (const f of fileList) {
    const path = (useRelativePath && f.webkitRelativePath) || f.name
    // Only read files a skill can hold; others are listed as skipped by parseSkill.
    out.push({ path, text: readableOnImport(path) ? await f.text() : '' })
  }
  return out
}

/**
 * SRS-8 FR-3.2, FR-3.4: write a skill, or import one, then go to the review screen.
 * @param {{ initialFiles: Record<string,string>, editing: boolean, onReview: (files, ignored) => void,
 *           onCancel: () => void }} props
 */
export default function SkillEditor({ initialFiles, editing, onReview, onCancel }) {
  // SRS-8 FR-3: the control that opened this screen is gone, so the focus moves to the title
  const titleRef = useRef(null)
  useEffect(() => titleRef.current?.focus(), [])
  const [skillMd, setSkillMd] = useState(initialFiles['SKILL.md'] ?? '')
  const [others, setOthers] = useState(() =>
    Object.entries(initialFiles).filter(([p]) => p !== 'SKILL.md').map(([path, text]) => ({ path, text }))
  )
  const [importNote, setImportNote] = useState('')
  const [pathError, setPathError] = useState('')
  const [ignored, setIgnored] = useState([])
  const filesInput = useRef(null)
  const folderInput = useRef(null)

  const update = (i, patch) => setOthers((list) => list.map((e, j) => (j === i ? { ...e, ...patch } : e)))
  const remove = (i) => setOthers((list) => list.filter((_, j) => j !== i))
  const addFile = () => {
    let n = others.length + 1
    while (others.some((e) => e.path === `notes-${n}.md`)) n++
    setOthers((list) => [...list, { path: `notes-${n}.md`, text: '' }])
  }
  const review = () => {
    const files = { 'SKILL.md': skillMd }
    for (const { path, text } of others) {
      const p = path.trim()
      if (!p) return setPathError('Every file needs a path.')
      if (p in files) return setPathError(`Two files have the path "${p}".`)
      files[p] = text
    }
    setPathError('')
    onReview(files, ignored)
  }

  const onImport = async (e, folder) => {
    const entries = await readEntries([...e.target.files], folder)
    e.target.value = ''
    if (!entries.length) return
    const { files: imported, ignored: out, missingSkillMd } = filesFromImport(entries)
    if (missingSkillMd) {
      setImportNote('No SKILL.md found. A skill needs a SKILL.md file.')
      return
    }
    setImportNote(`Imported ${Object.keys(imported).length} files.`)
    setIgnored(out)
    setSkillMd(imported['SKILL.md'])
    setOthers(Object.entries(imported).filter(([p]) => p !== 'SKILL.md').map(([path, text]) => ({ path, text })))
  }

  return (
    <section data-keeps-escape className={styles.editor} aria-label={editing ? 'Edit skill' : 'New skill'}>
      <h3 ref={titleRef} tabIndex={-1} className={styles.title}>{editing ? 'Edit skill' : 'New skill'}</h3>
      {!editing && (
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={() => filesInput.current?.click()}>
            Import files
          </button>
          <button type="button" className={styles.secondary} onClick={() => folderInput.current?.click()}>
            Import folder
          </button>
          <input ref={filesInput} type="file" multiple hidden onChange={(e) => onImport(e, false)} aria-label="Import files" />
          <input ref={folderInput} type="file" hidden webkitdirectory="" onChange={(e) => onImport(e, true)} aria-label="Import folder" />
        </div>
      )}
      {importNote && <p role="status" className={styles.hint}>{importNote}</p>}

      <label className={styles.fieldLabel} htmlFor="skill-md">SKILL.md (paste a skill here, or write one)</label>
      <textarea
        id="skill-md"
        className={styles.textarea}
        rows={14}
        spellCheck={false}
        value={skillMd}
        onChange={(e) => setSkillMd(e.target.value)}
      />

      {others.map(({ path: p, text }, i) => (
        <div key={i} className={styles.otherFile}>
          <label className={styles.fieldLabel} htmlFor={`skill-path-${i}`}>File path</label>
          <div className={styles.row}>
            <input
              id={`skill-path-${i}`}
              className={styles.input}
              value={p}
              onChange={(e) => update(i, { path: e.target.value })}
            />
            <button type="button" className={styles.secondary} onClick={() => remove(i)} aria-label={`Remove ${p || 'file'}`}>
              Remove
            </button>
          </div>
          <label className={styles.srOnly} htmlFor={`skill-text-${i}`}>Text of {p}</label>
          <textarea
            id={`skill-text-${i}`}
            className={styles.textarea}
            rows={6}
            spellCheck={false}
            value={text}
            onChange={(e) => update(i, { text: e.target.value })}
          />
        </div>
      ))}

      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={addFile}>Add file</button>
      </div>
      {pathError && <p role="alert" className={styles.errorText}>{pathError}</p>}
      <div className={styles.actions}>
        <button type="button" className={styles.primary} onClick={review}>Review</button>
        <button type="button" className={styles.secondary} onClick={onCancel}>Cancel</button>
      </div>
    </section>
  )
}
