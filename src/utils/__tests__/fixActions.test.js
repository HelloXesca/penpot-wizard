// SRS-26 FR-3.1 to FR-3.4, FR-3.10, FR-3.11, FR-3.13.
import { describe, it, expect, afterEach } from 'vitest'
import {
  accessibleName, actionFor, bulkAction, needsPreview, previewOf, refusalText, registerKindTexts, resultText, unavailableFor, KIND_TEXTS, STROKE_FIX,
} from '../fixActions'
import { lintDesign } from '../../plugin/beautyLint'
import { page, rect, solid } from '../../plugin/__tests__/beautyFixtures'

const asset = (over = {}) => ({ type: 'colour', id: 'c', libraryId: 'acme', libraryName: 'Acme DS', name: 'Danger / Red', value: { color: '#d92d20', opacity: 1 }, ...over })
const paint = { property: 'fill', index: 0, color: '#d92d20', opacity: 1, refId: null, token: false }
const action = (id, over = {}) => actionFor('link-colour', { targets: [{ type: 'layer', id }], expects: [[paint]], pageId: 'p', asset: asset(), lossless: true, ...over })
const F = (id, over = {}) => ({ key: id, rule: 'R-1', level: 'warning', asset: asset(), action: action(id), ...over })

afterEach(() => { delete KIND_TEXTS.test })

describe('SRS-26 AC-2 the contract', () => {
  it('returns the FR-3.2 fields', () => {
    expect(action('a')).toMatchObject({ kind: 'link-colour', label: 'Link to Danger / Red', pageId: 'p', lossless: true, unavailable: null })
    for (const k of ['kind', 'label', 'targets', 'pageId', 'asset', 'lossless', 'expects', 'unavailable']) expect(action('a')).toHaveProperty(k)
    expect(() => actionFor('link-colour', { targets: [{ type: 'layer', id: 'a' }, { type: 'asset', id: 'b' }], expects: [], asset: asset(), lossless: true })).toThrow()
  })

  it('a lossless action needs no preview, one with choices or a lossy one does', () => {
    expect(needsPreview(action('a'))).toBe(false)
    expect(needsPreview(action('a', { asset: asset({ choices: [asset({ id: 'd' })] }) }))).toBe(true)
    expect(needsPreview(action('a', { lossless: false }))).toBe(true)
  })

  it('AC-5: 240 findings of one asset give "Link the first 100 of 240" and 100 targets', () => {
    const a = bulkAction(Array.from({ length: 240 }, (_, i) => F(`s${i}`)))
    expect(a.label).toBe('Link the first 100 of 240')
    expect(a.targets).toHaveLength(100)
    expect(a.total).toBe(240)
    expect(accessibleName(a)).toBe('Link the first 100 of 240 layers to Danger / Red (Acme DS)')
  })

  it('AC-5: two rules, levels or assets in one bulk action throw, and a layer with two paints is one target', () => {
    expect(() => bulkAction([F('a'), F('b', { rule: 'R-3' })])).toThrow()
    expect(() => bulkAction([F('a'), F('b', { level: 'hint' })])).toThrow()
    expect(() => bulkAction([F('a'), F('b', { asset: asset({ id: 'z' }) })])).toThrow()
    const two = bulkAction([F('a'), F('a', { action: action('a', { expects: [[{ ...paint, index: 1 }]] }) }), F('b')])
    expect(two.targets.map((t) => t.id)).toEqual(['a', 'b'])
    expect(two.expects[0]).toHaveLength(2)
    expect(two.label).toBe('Link all 2')
  })

  it('AC-2 (FR-3.10): each row of the result table', () => {
    const many = bulkAction(Array.from({ length: 12 }, (_, i) => F(`s${i}`)))
    const ids = (n) => Array.from({ length: n }, (_, i) => `s${i}`)
    expect(resultText(many, { fixed: ids(12), skipped: [], failed: [] })).toBe('Linked 12 layers. To undo, click the canvas and press Ctrl+Z (Cmd+Z on Mac).')
    expect(resultText(many, { fixed: ids(11), skipped: ['x'], failed: [] })).toBe('Linked 11 of 12 layers. 1 changed since the check, so it was left alone.')
    expect(resultText(many, { fixed: [], skipped: ids(12), failed: [] })).toBe('Nothing was changed. The design is different now. Check again.')
    expect(resultText(many, { reason: 'asset-gone' })).toBe('Nothing was changed. Danger / Red is no longer in Acme DS.')
    expect(resultText(many, { fixed: [], skipped: [], failed: ids(2) })).toBe('Penpot did not apply the change to 2 layers. They are as they were. You may not have edit access.')
    expect(resultText(action('a'), { fixed: ['a'], skipped: [], failed: [] })).toContain('Linked 1 layer.')
  })

  it('FR-3.7: the refusals', () => {
    expect(refusalText('turn')).toBe('Wait for the agent to finish')
    expect(refusalText('busy')).toBe('Another fix is running')
    expect(refusalText('move')).toBe('Wait for the move to finish')
    expect(refusalText('page', { pageName: 'Checkout' })).toBe('Open page Checkout to fix this')
    expect(refusalText('foreign', { libraryName: 'Acme DS' })).toBe('This belongs to Acme DS. Open that file to change it.')
  })

  it('FR-3.4: the preview, in order', () => {
    const many = bulkAction(Array.from({ length: 12 }, (_, i) => F(`s${i}`)))
    expect(Object.entries(previewOf(many, { fixed: Array(12).fill('x') }))).toEqual([
      ['changes', 'Link: #D92D20 to Danger / Red (Acme DS)'],
      ['stays', 'The colour, its opacity and the other fills stay.'],
      ['lost', 'Nothing is lost'],
      ['usable', 12],
      ['count', '12 layers'],
      ['effects', null],
    ])
  })

  it('AC-11 (FR-3.13): no label is "Fix", "OK" or "Apply", and each accessible name has the layer, asset or count', () => {
    for (const a of [action('a'), bulkAction([F('a'), F('b')])]) expect(a.label).not.toMatch(/^(Fix|OK|Apply)\b/i)
    expect(accessibleName(action('a'), { layerName: 'Card title' })).toBe('Link Card title to Danger / Red (Acme DS)')
    expect(accessibleName(bulkAction(Array.from({ length: 12 }, (_, i) => F(`s${i}`))))).toBe('Link all 12 layers to Danger / Red (Acme DS)')
  })

  it('AC-2: a test kind with asset targets and pageId null works with the contract as it is', () => {
    registerKindTexts('test', { done: 'Renamed', noun: ['component', 'components'], one: (a) => `Rename to ${a.name}`, all: (n) => `Rename all ${n}`, first: (m, n) => `Rename the first ${m} of ${n}`, args: () => ({}), preview: () => ({ changes: 'c', stays: 's', lost: 'l' }) })
    const a = actionFor('test', { targets: [{ type: 'asset', id: 'x', libraryId: 'me' }], asset: asset(), expects: [null], lossless: false })
    expect(a.pageId).toBeNull()
    expect(needsPreview(a)).toBe(true)
    expect(resultText(a, { fixed: ['x'], skipped: [], failed: [] })).toContain('Renamed 1 component.')
  })

  it('D-4.2-1, D-4.2-5: a token and a stroke have a reason; strokes have a button since their trial', () => {
    expect(STROKE_FIX).toBe(true)
    expect(unavailableFor('token', 'fill')).toBe('A token cannot be linked with one undo step yet.')
    expect(unavailableFor('colour', 'stroke', false)).toBe('Linking a stroke is not tested yet.')
    expect(unavailableFor('colour', 'stroke')).toBeNull()
    expect(unavailableFor('colour', 'fill')).toBeNull()
  })

  it('R-1 gives each finding its action', () => {
    const colours = [{ type: 'colour', id: 'c', libraryId: 'acme', libraryName: 'Acme DS', name: 'Danger / Red', color: '#d92d20', opacity: 1 }]
    const node = rect('a', 0, 0, 100, 40, { fills: [solid('#d92d20')] })
    const [f] = lintDesign(page([node]), { rules: ['R-1'], reuse: { colours, tokens: [], pageId: 'p' } }).findings
    expect(f.action).toMatchObject({ kind: 'link-colour', pageId: 'p', lossless: true, unavailable: null, targets: [{ type: 'layer', id: 'a' }] })
    const token = { type: 'token', id: 't', libraryId: 'me', libraryName: 'this file', name: 'color.danger', color: '#d92d20', opacity: 1 }
    const tokened = rect('t', 200, 0, 40, 40, { fills: [], tokens: ['fill'] })
    const [g] = lintDesign(page([node, tokened]), { rules: ['R-1'], reuse: { colours, tokens: [token], pageId: 'p' } }).findings
    expect(g.action.unavailable).toBe('A token cannot be linked with one undo step yet.')
    expect(g.action.other).toMatchObject({ asset: { id: 'c' }, unavailable: null })
  })
})

describe('SRS-26 FR-1.7 the preview of a near colour', () => {
  it('AC-2: says the change of colour and what is lost', () => {
    const near = action('a', { lossless: false, expects: [[{ ...paint, color: '#d92d21' }]] })
    expect(previewOf(near, { fixed: ['a'] })).toMatchObject({
      changes: 'Colour: #D92D21 to #D92D20, linked to Danger / Red (Acme DS)',
      stays: 'The opacity and the other fills stay.',
      lost: ['The colour #D92D21.'],
    })
  })

  it('AC-2: stays names what the targets have: fills, strokes or both; a text style says what is lost under a heading', () => {
    const stroke = { ...paint, property: 'stroke' }
    const stays = (expects) => previewOf(action('a', { lossless: false, expects }), { fixed: ['a'] }).stays
    expect(stays([[paint, stroke]])).toBe('The colour, its opacity, the stroke width and the other fills stay.')
    expect(stays([[stroke]])).toBe('The colour, its opacity and the stroke width stay.')
    expect(stays([[{ ...paint, color: '#d92d21' }, { ...stroke, color: '#d92d21' }]])).toBe('The opacity, the stroke width and the other fills stay.')
    const text = actionFor('use-text-style', { targets: [{ type: 'layer', id: 't' }], asset: { type: 'typography', id: 'h', libraryName: 'this file', name: 'Body', value: {} }, expects: [[{}]], lossless: false })
    expect(previewOf(text, { fixed: ['t'] }).lost).toEqual(['The values above. The text may wrap differently.'])
  })
})

describe('SRS-26 FR-3.1 a kind of its own words', () => {
  it('AC-2: asset targets without an asset: label, name, preview data and result come from the kind', () => {
    registerKindTexts('test-rename', {
      verb: 'Rename', to: 'to', progress: 'Renaming…', legend: 'Rename to', done: 'Renamed', noun: ['component', 'components'],
      one: () => 'Rename component', all: (n) => `Rename all ${n}`, first: (m, n) => `Rename ${m} of ${n}`, args: () => ({}),
      preview: (action, asset, fresh) => ({ changes: `Rename: ${fresh.from}`, stays: 's', lost: fresh.lost }),
    })
    const a = actionFor('test-rename', { targets: [{ type: 'asset', id: 'c', libraryId: 'me' }], lossless: false, expects: [[]] })
    expect(a.label).toBe('Rename component')
    expect(accessibleName(a)).toBe('Rename 1 component')
    expect(accessibleName(a, { layerName: 'Card' })).toBe('Rename Card')
    expect(previewOf(a, { fixed: ['c'], preview: { from: 'Old', lost: 'The old name' } })).toMatchObject({ changes: 'Rename: Old', lost: 'The old name', usable: 1 })
    expect(resultText(a, { fixed: ['c'], skipped: [], failed: [] })).toContain('Renamed 1 component.')
    expect(resultText(a, { reason: 'asset-gone' })).toBe('Nothing was changed. Check again.')
  })
})

describe('SRS-26 the action of a replacement', () => {
  const component = { type: 'component', id: 'k', libraryId: 'acme', libraryName: 'Acme DS', name: 'Card / Product' }
  const one = (id, over = {}) => actionFor('replace-with-component', { targets: [{ type: 'layer', id }], expects: [[]], asset: component, lossless: false, ...over })
  const finding = (id, over) => ({ rule: 'R-3', level: 'warning', asset: component, action: one(id, over) })

  it('AC-5 (FR-3.11): 45 parts of one component give the first 20', () => {
    const bulk = bulkAction(Array.from({ length: 45 }, (_, i) => finding(`l${i}`)))
    expect(bulk.label).toBe('Replace the first 20 of 45')
    expect(bulk.targets).toHaveLength(20)
  })

  it('AC-5: only the choices every part has are offered for all of them', () => {
    const x = { ...component, id: 'x' }
    const bulk = bulkAction([finding('a', { asset: { ...component, choices: [x] } }), finding('b')])
    expect(bulk.asset.choices).toEqual([])
  })

  it('AC-11 (FR-3.13): the names start with Replace or Link and hold the layer and the component', () => {
    expect(accessibleName(one('a'), { layerName: 'Card 3' })).toBe('Replace Card 3 with Card / Product (Acme DS)')
    const back = one('a', { wording: 'link-back' })
    expect(back.label).toBe('Link back to Card / Product')
    expect(accessibleName(back, { layerName: 'Button' })).toBe('Link Button back to Card / Product (Acme DS)')
    expect(bulkAction([finding('a', { wording: 'link-back' }), finding('b', { wording: 'link-back' })]).label).toBe('Link back all 2')
  })

  it('AC-2 (FR-3.10): the result says how many were replaced', () => {
    expect(resultText(one('a'), { fixed: ['a'], skipped: ['b'], failed: [] })).toBe('Replaced 1 of 2 parts. 1 changed since the check, so it was left alone.')
    expect(resultText(one('a'), { reason: 'page', fixed: [], skipped: [], failed: [], unknown: ['a'] })).toMatch(/not known/)
  })
})

describe('SRS-26 a replacement that did not come out as the part', () => {
  it('AC-3: says so, not that edit access is missing', () => {
    const a = actionFor('replace-with-component', { targets: [{ type: 'layer', id: 'a' }], expects: [[]], asset: { type: 'component', id: 'k', libraryId: 'l', libraryName: 'L', name: 'C' }, lossless: false })
    expect(resultText(a, { fixed: [], skipped: [], failed: ['a'] })).toBe('The instance did not come out as the part, so 1 part was left as it was.')
  })
})

describe('SRS-26 a replacement that lost its page', () => {
  it('AC-3: says that an extra instance may be there', () => {
    const a = actionFor('replace-with-component', { targets: [{ type: 'layer', id: 'a' }], expects: [[]], asset: { type: 'component', id: 'k', libraryId: 'l', libraryName: 'L', name: 'C' }, lossless: false })
    expect(resultText(a, { reason: 'page', fixed: [], skipped: [], failed: [], unknown: ['a'] })).toContain('An extra instance may be there.')
  })
})

describe('SRS-26 FR-5.5 use-token texts', () => {
  const tk = (over = {}) => ({ type: 'token', id: 't', libraryId: 'me', libraryName: 'this file', name: 'radius.md', value: { type: 'borderRadius', value: 8 }, ...over })
  const a = actionFor('use-token', { targets: [{ type: 'layer', id: 'a' }], expects: [[{ property: 'radius', value: 8 }]], asset: tk(), lossless: true })

  it('AC-2: label, preview and what a theme loses', () => {
    expect(a.label).toBe('Use token radius.md')
    expect(previewOf(a, { fixed: ['a'] })).toMatchObject({ changes: 'Token radius.md on corner radius 8', stays: 'The value stays 8.', lost: 'Nothing is lost' })
    expect(previewOf(a, { fixed: ['a'] }, tk({ themed: true })).lost).toBe('Nothing now. The value can change when the theme changes.')
    expect(accessibleName(a, { layerName: 'Card' })).toBe('Link Card to token radius.md')
  })
})

describe('SRS-26 FR-5.2 use-text-style texts', () => {
  const six = { fontFamily: 'Inter', fontSize: '16', fontWeight: '400', fontStyle: 'normal', lineHeight: '1.2', letterSpacing: '0', textTransform: 'none' }
  const style = { type: 'typography', id: 'y', libraryId: 'acme', libraryName: 'Acme DS', name: 'Body', value: six }
  const now = { ...six, fontSize: 15, fontWeight: 400, lineHeight: 1.2, letterSpacing: 0 }
  const a = actionFor('use-text-style', { targets: [{ type: 'layer', id: 'a' }], expects: [[now]], asset: style, lossless: false })

  it('AC-2: one line per value that changes, and what stays and is lost', () => {
    expect(a.label).toBe('Use Body')
    expect(previewOf(a, { fixed: ['a'] })).toMatchObject({
      changes: ['Font size: 15 to 16'],
      stays: 'Content, colour, alignment and position stay.',
      lost: ['The values above. The text may wrap differently.'],
      count: '1 text',
    })
    expect(resultText(a, { fixed: ['a'], skipped: [], failed: [] })).toContain('Changed 1 text.')
  })
})

describe('SRS-26 FR-5.2 the preview of a case', () => {
  it('AC-2: "Case: none to uppercase"', () => {
    const six = { fontFamily: 'Inter', fontSize: '16', fontWeight: '400', fontStyle: 'normal', lineHeight: '1.2', letterSpacing: '0', textTransform: 'none' }
    const style = { type: 'typography', id: 'y', libraryId: 'acme', libraryName: 'Acme DS', name: 'Caps', value: { ...six, textTransform: 'uppercase' } }
    const a = actionFor('use-text-style', { targets: [{ type: 'layer', id: 'a' }], expects: [[six]], asset: style, lossless: false })
    expect(previewOf(a, { fixed: ['a'] }).changes).toEqual(['Case: none to uppercase'])
  })
})

describe('SRS-25 FR-6.3 the texts of the asset kinds', () => {
  const entry = (over) => [{ assetType: 'component', name: 'Primary', path: 'button', field: 'path', to: 'Button', ...over }]
  const action = (kind, entries) => actionFor(kind, { targets: entries.map((_, i) => ({ type: 'asset', id: `a${i}`, libraryId: 'f' })), expects: entries, lossless: false })

  it('one asset is named by the button, several are counted', () => {
    const one = action('rename-asset', [entry()])
    expect(one.label).toBe('Rename to Button / Primary')
    expect(accessibleName(one)).toBe('Rename to Button / Primary: button / Primary')
    const all = action('move-asset-folder', [entry({ assetType: 'colour', path: 'Misc', to: 'Acme / Misc' }), entry({ assetType: 'colour', name: 'Red', path: '', to: 'Acme' })])
    expect([all.label, accessibleName(all)]).toEqual(['Move all 2', 'Move all 2 assets'])
  })

  it('FR-3.5: the preview says the change, the layers that are renamed and the other files', () => {
    const rename = previewOf(action('rename-asset', [entry({ variantSet: true })]), { fixed: ['a0'] })
    expect(rename).toMatchObject({ changes: ['Name: button / Primary to Button / Primary'], lost: 'Nothing is lost', effects: 'Every file that uses this library gets the change.', usable: 1, count: '1 asset' })
    expect(rename.stays.join(' ')).toMatch(/layer name.*renamed by hand keep theirs.*whole variant set/)
    const move = previewOf(action('move-asset-folder', [entry({ assetType: 'typography', path: '', to: 'Text' })]), { fixed: [] })
    expect(move.changes).toEqual(['Folder: none to Text'])
    expect(move.stays).toEqual(['Ids, values and the layers that use them stay.'])
    expect(move.blocked).toBe('It changed since the check. Check again.')
  })
})

describe('SRS-25 FR-6.3 repairs of the asset texts', () => {
  const colour = (i) => [{ assetType: 'colour', name: `C${i}`, path: 'Misc', field: 'path', to: 'Acme / Misc' }]
  const action = (from, n, total) => actionFor('move-asset-folder', {
    targets: Array.from({ length: n }, (_, i) => ({ type: 'asset', id: `a${from + i}`, libraryId: 'f' })),
    expects: Array.from({ length: n }, (_, i) => colour(from + i)), lossless: false, ...(total ? { total } : {}),
  })
  const finding = (a) => ({ rule: 'H-3', level: 'hint', action: a })

  it('R4: a group counts also the assets that a finding cut off', () => {
    expect(bulkAction([finding(action(0, 20, 25)), finding(action(100, 1))]).label).toBe('Move the first 20 of 26')
  })

  it('R5: a refusal of another file never says "undefined"', () => {
    expect(resultText(action(0, 1), { reason: 'foreign' })).toBe('This belongs to another file. Open that file to change it.')
  })
})
