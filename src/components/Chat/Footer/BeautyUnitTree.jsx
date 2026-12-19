import { useState, useMemo, useRef } from 'react'
import { useStore } from '@nanostores/react'
import BeautyFinding from './BeautyFinding'
import { $beautyAnalysis, analyseUnit, hasBoardAnalyser } from '@/stores/beautyLintStore'
import styles from './BeautyRow.module.css'

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`

function ownLabel(u) {
  const parts = []
  if (u.owned.warnings) parts.push(plural(u.owned.warnings, 'warning'))
  if (u.owned.hints) parts.push(plural(u.owned.hints, 'hint'))
  const below = u.below.warnings + u.below.hints
  if (below) parts.push(`${below} more inside`)
  return `${u.name}: ${parts.join(', ')}`
}

function Report({ analysis }) {
  if (!analysis) return null
  if (analysis.status === 'running') return <p className={styles.report}>Analysing…</p>
  if (analysis.status === 'failed') return <p className={styles.report}>Couldn't analyse this board.</p>
  const { values = [], note } = analysis.report ?? {}
  return (
    <ul className={`${styles.items} ${styles.report}`} data-testid="beauty-report">
      {values.map((v) => (
        <li key={v.id}>{v.label}: {v.value} ({v.range}){v.ok ? '' : ' Outside the usual range'}</li>
      ))}
      {note && <li>{note}</li>}
    </ul>
  )
}

/** SRS-15 FR-5.2a: the By unit view as a tree. FR-5.7: an Analyse button when an analyser is set. */
function BeautyUnitTree({ tree }) {
  const analysis = useStore($beautyAnalysis)
  const analyserSet = hasBoardAnalyser()
  const ids = useMemo(() => new Set(tree.map((u) => u.id)), [tree])
  const rows = useMemo(() => {
    const kids = new Map()
    const roots = []
    for (const u of tree) {
      if (u.parentId && ids.has(u.parentId)) {
        if (!kids.has(u.parentId)) kids.set(u.parentId, [])
        kids.get(u.parentId).push(u)
      } else roots.push(u)
    }
    return { kids, roots }
  }, [tree, ids])

  const [openOverride, setOpenOverride] = useState({})
  const [focusId, setFocusId] = useState(null)
  const refs = useRef(new Map())

  const level = (u) => { let n = 1; for (let p = u; p.parentId && ids.has(p.parentId); p = tree.find((x) => x.id === p.parentId)) n += 1; return n }
  const isOpen = (u) => openOverride[u.id] ?? level(u) <= 2

  const flat = []
  const walk = (list) => { for (const u of list) { flat.push(u); if (isOpen(u) && rows.kids.has(u.id)) walk(rows.kids.get(u.id)) } }
  walk(rows.roots)
  const current = flat.find((u) => u.id === focusId) ?? flat[0]

  const move = (u) => { if (!u) return; setFocusId(u.id); refs.current.get(u.id)?.focus() }
  const toggle = (u, value) => setOpenOverride((o) => ({ ...o, [u.id]: value ?? !isOpen(u) }))

  const onKeyDown = (e, u) => {
    const i = flat.indexOf(u)
    const hasKids = rows.kids.has(u.id) || u.findings.length > 0
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); move(flat[i + 1]); break
      case 'ArrowUp': e.preventDefault(); move(flat[i - 1]); break
      case 'Home': e.preventDefault(); move(flat[0]); break
      case 'End': e.preventDefault(); move(flat[flat.length - 1]); break
      case 'ArrowRight':
        e.preventDefault()
        if (hasKids && !isOpen(u)) toggle(u, true)
        else if (rows.kids.has(u.id)) move(rows.kids.get(u.id)[0])
        break
      case 'ArrowLeft':
        e.preventDefault()
        if (isOpen(u) && hasKids) toggle(u, false)
        else if (u.parentId && ids.has(u.parentId)) move(tree.find((x) => x.id === u.parentId))
        break
      case 'Enter':
      case ' ':
        e.preventDefault(); toggle(u); break
      default:
    }
  }

  const renderUnit = (u) => (
    <li key={u.id} role="none">
      <div
        role="treeitem"
        aria-expanded={rows.kids.has(u.id) || u.findings.length ? isOpen(u) : undefined}
        aria-level={level(u)}
        tabIndex={current?.id === u.id ? 0 : -1}
        ref={(el) => { if (el) refs.current.set(u.id, el); else refs.current.delete(u.id) }}
        className={styles.treeItem}
        onClick={() => { setFocusId(u.id); toggle(u) }}
        onFocus={() => setFocusId(u.id)}
        onKeyDown={(e) => onKeyDown(e, u)}
      >
        {ownLabel(u)}
      </div>
      {analyserSet && u.role !== 'page' && (
        <button type="button" className={styles.smallButton} aria-label={`Analyse ${u.name}`} onClick={() => analyseUnit(u)}>Analyse</button>
      )}
      <Report analysis={analysis[u.id]} />
      {isOpen(u) && (
        <>
          {u.findings.length > 0 && (
            <ul className={styles.items}>
              {u.findings.map((f) => <BeautyFinding key={f.key} finding={f} />)}
            </ul>
          )}
          {rows.kids.has(u.id) && (
            <ul role="group" className={styles.treeChildren}>{rows.kids.get(u.id).map(renderUnit)}</ul>
          )}
        </>
      )}
    </li>
  )

  return (
    <ul role="tree" aria-label="Findings by unit" className={styles.tree}>
      {rows.roots.map(renderUnit)}
    </ul>
  )
}

export default BeautyUnitTree
