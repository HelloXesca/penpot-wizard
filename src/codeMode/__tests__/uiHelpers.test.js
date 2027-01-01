import { describe, it, expect, vi } from 'vitest'
import { makeUi, addUi, getsUi, setUiSet, uiTexts, UI_SETS, UI_HELPER_AGENT_IDS, UI_PROMPT } from '../uiHelpers.js'
import { UI_ICONS } from '@/assets/uiIcons.js'
import { prepareScript, findSesForbiddenTokens } from '../prepareScript.js'
import { ApiError } from '../facadeCore.js'

function recording() {
  const calls = []
  let n = 0
  const make = (fn, extra = () => ({})) => vi.fn(async (args) => {
    calls.push([fn, args])
    n += 1
    const x = args.parentX ?? args.x ?? 0
    const y = args.parentY ?? args.y ?? 0
    return { shape: { id: `${fn}-${n}`, x: 1000 + x, y: 2000 + y, width: args.width ?? 80, height: args.height ?? 17, ...extra(args) } }
  })
  const api = {
    createRectangle: make('createRectangle'),
    createText: make('createText'),
    createBoard: make('createBoard'),
    importSvg: make('importSvg'),
    getShape: vi.fn(async ({ shapeId }) => {
      calls.push(['getShape', { shapeId }])
      return { shape: { id: shapeId, x: 500, y: 600 } }
    }),
  }
  return { api, calls, ui: makeUi(api, UI_ICONS) }
}

describe('SRS-34 AC-9: the ui helpers', () => {
  it('SRS-34 AC-9: positions are relative to the parent', async () => {
    const { ui, calls } = recording()
    const outer = await ui.frame(null, { x: 100, y: 50, width: 390, height: 844, fill: '#ffffff', name: 'Screen' })
    const inner = await ui.frame(outer, { x: 16, y: 96, width: 358, height: 120, radius: 16 })
    const box = await ui.box(inner, { x: 4, y: 8, width: 10, height: 12, stroke: { color: '#000000' }, shadow: { blur: 4 } })
    const text = await ui.text('some-id', 'Hello', { x: 5, y: 6, width: 100, size: 14, color: '#111111' })
    await ui.text(inner, 'Plain')
    await ui.icon(inner, 'home', { x: 2, y: 3, size: 16, color: '#7c3aed' })

    expect(calls[0]).toEqual(['createBoard', { x: 100, y: 50, width: 390, height: 844, fills: [{ fillColor: '#ffffff' }], name: 'Screen' }])
    expect(calls[1][1]).toMatchObject({ parentId: outer.id, parentX: 16, parentY: 96, borderRadius: 16 })
    expect(calls[2][1]).toMatchObject({
      parentId: inner.id, parentX: 4, parentY: 8,
      strokes: [{ strokeColor: '#000000', strokeWidth: 1, strokeAlignment: 'inner', strokeStyle: 'solid' }],
      shadows: [{ style: 'drop-shadow', 'offset-x': 0, 'offset-y': 4, blur: 4, spread: 0, color: { color: '#000000', opacity: 0.12 } }],
    })
    expect(box).toEqual({ id: box.id, x: 4, y: 8, width: 10, height: 12 })
    expect(calls[3][1]).toMatchObject({ parentId: 'some-id', parentX: 5, parentY: 6, characters: 'Hello', width: 100, growType: 'auto-height', fontSize: 14, fills: [{ fillColor: '#111111' }] })
    expect(text.height).toBe(17)
    expect(calls[4][1]).toEqual({ parentId: inner.id, parentX: 0, parentY: 0, characters: 'Plain', growType: 'auto-width' })
    // the parent is read at the time of the icon, wherever it has been moved
    expect(calls[5]).toEqual(['getShape', { shapeId: inner.id }])
    expect(calls[6][0]).toBe('importSvg')
    expect(calls[6][1]).toMatchObject({ parentId: inner.id, x: 502, y: 603, width: 16, name: 'icon-home' })
    expect(calls[6][1].svg).toContain('stroke="#7c3aed"')
  })

  it('SRS-34 AC-9: an icon in a parent with a layout or not made by ui reads the parent', async () => {
    const { ui, calls } = recording()
    const column = await ui.frame(null, { layout: 'column', gap: 8, padding: 4 })
    expect(calls[0][1].flex).toEqual({ dir: 'column', rowGap: 8, columnGap: 8, verticalPadding: 4, horizontalPadding: 4 })
    await ui.icon(column, 'home', { x: 1 })
    await ui.icon('abc', 'home')
    expect(calls.filter(([fn]) => fn === 'getShape').map(([, a]) => a.shapeId)).toEqual([column.id, 'abc'])
    expect(calls.at(-1)[1]).toMatchObject({ x: 500, y: 600, width: 24 })
  })

  it('SRS-34 AC-9: a text waits until Penpot has measured it, and only so long', async () => {
    const late = (heights) => {
      const waits = []
      const api = {
        createText: async () => ({ shape: { id: 't', width: 1, height: 1 } }),
        getShape: async () => ({ shape: { id: 't', width: 90, height: heights.shift() ?? 1 } }),
      }
      return { waits, ui: makeUi(api, UI_ICONS, async (ms) => { waits.push(ms) }) }
    }
    const soon = late([1, 64])
    expect(await soon.ui.text('p', 'a')).toMatchObject({ width: 90, height: 64 })
    expect(soon.waits).toHaveLength(2)

    const never = late([])
    expect(await never.ui.text('p', 'a')).toMatchObject({ height: 1 })
    expect(never.waits[0]).toBe(20)
    expect(never.waits.reduce((a, b) => a + b, 0)).toBe(500)
  })

  it('SRS-34 AC-9: a colour that is none names the helper and the option', async () => {
    const { ui, calls } = recording()
    await expect(ui.box('p', { fill: 'red' })).rejects.toThrow('ui.box: option "fill"')
    await expect(ui.box('p', { stroke: { color: 'red' } })).rejects.toThrow('ui.box: option "stroke"')
    await expect(ui.frame(null, { shadow: { color: 'red' } })).rejects.toThrow('ui.frame: option "shadow"')
    await expect(ui.text('p', 'a', { color: 'red' })).rejects.toThrow('ui.text: option "color"')
    expect(calls).toEqual([])
  })

  it('SRS-34 AC-9: only null puts a frame on the page', async () => {
    const { ui, calls } = recording()
    await expect(ui.frame(undefined, { width: 10 })).rejects.toThrow('ui.frame: give a parent')
    await expect(ui.frame()).rejects.toThrow('ui.frame: give a parent')
    expect(calls).toEqual([])
    await ui.frame(null)
    expect(calls).toHaveLength(1)
  })

  it('SRS-34 AC-9: a user\'s own agent does not get ui by its id', () => {
    expect(getsUi({ id: 'drawer', isUserCreated: true })).toBe(false)
  })

  it('SRS-34 AC-9: an icon has the size asked for and keeps its 24 px box', async () => {
    const { ui, calls } = recording()
    await ui.icon('p', 'minus', { size: 48 })
    const [, args] = calls.find(([fn]) => fn === 'importSvg')
    expect(args.width).toBe(48)
    expect(args.svg).toContain('viewBox="0 0 24 24"')
    expect(args.svg).toContain('d="M0 0h24v24H0z" fill="none" stroke="none"')
    expect(args.svg).toContain('stroke="#111111"')
  })

  const issue = (path) => () => {
    throw new ApiError('api.x: invalid arguments', { fn: 'x', issues: [{ path, message: 'bad value' }] })
  }
  it.each([
    ['box', 'createRectangle', 'fills.0.fillColor', 'fill', (ui) => ui.box('p', { fill: 1 })],
    ['box', 'createRectangle', 'borderRadius', 'radius', (ui) => ui.box('p', { radius: 'a' })],
    ['box', 'createRectangle', 'width', 'width', (ui) => ui.box('p', { width: 'a' })],
    ['box', 'createRectangle', 'parentX', 'x', (ui) => ui.box('p', { x: 'a' })],
    ['box', 'createRectangle', 'strokes.0.strokeWidth', 'stroke', (ui) => ui.box('p', { stroke: { width: 'a' } })],
    ['box', 'createRectangle', 'shadows.0.blur', 'shadow', (ui) => ui.box('p', { shadow: { blur: 'a' } })],
    ['box', 'createRectangle', 'tokens.0.attr', 'tokens', (ui) => ui.box('p', { tokens: [{}] })],
    ['text', 'createText', 'fontSize', 'size', (ui) => ui.text('p', 't', { size: 'big' })],
    ['text', 'createText', 'fontWeight', 'weight', (ui) => ui.text('p', 't', { weight: 'x' })],
    ['text', 'createText', 'fills.0.fillColor', 'color', (ui) => ui.text('p', 't', { color: 2 })],
    ['text', 'createText', 'align', 'align', (ui) => ui.text('p', 't', { align: 'x' })],
    ['frame', 'createBoard', 'flex.rowGap', 'gap', (ui) => ui.frame('p', { layout: 'row', gap: 'a' })],
    ['frame', 'createBoard', 'flex.verticalPadding', 'padding', (ui) => ui.frame('p', { layout: 'row', padding: 'a' })],
    ['icon', 'importSvg', 'width', 'size', (ui) => ui.icon('p', 'home', { size: -1 })],
  ])('SRS-34 AC-9: a wrong value names the helper and the option: ui.%s, %s %s -> %s', async (name, fn, path, option, call) => {
    const { api, ui } = recording()
    api[fn].mockImplementation(issue(path))
    await expect(call(ui)).rejects.toThrow(`ui.${name}: option "${option}": bad value`)
  })

  it('SRS-34 AC-9: an unknown option, a wrong colour, a missing parent and a layout option alone are errors', async () => {
    const { ui, calls } = recording()
    await expect(ui.box('p', { fil: '#fff' })).rejects.toThrow('ui.box: unknown option "fil"')
    await expect(ui.box('p', { stroke: '#000' })).rejects.toThrow('ui.box: stroke options must be an object')
    await expect(ui.box('p', { shadow: { offsetX: 1 } })).rejects.toThrow('ui.box: unknown option "offsetX"')
    await expect(ui.box({}, {})).rejects.toThrow('ui.box: give a parent')
    await expect(ui.text('p', {})).rejects.toThrow('ui.text: the second argument is the text')
    await expect(ui.frame('p', { gap: 4 })).rejects.toThrow('ui.frame: option "gap": needs layout')
    await expect(ui.frame('p', { layout: 'grid' })).rejects.toThrow('ui.frame: option "layout"')
    await expect(ui.icon('p', 'home', { color: 'red"/><script' })).rejects.toThrow('ui.icon: option "color"')
    await expect(ui.icon('p', 'home', { x: '1' })).rejects.toThrow('ui.icon: option "x"')
    expect(calls).toEqual([])
  })

  it('SRS-34 AC-9: when Penpot does not measure one text, the next texts of the script do not wait', async () => {
    const { api } = recording()
    api.createText = vi.fn(async () => ({ shape: { id: 't', width: 1, height: 1 } }))
    api.getShape = vi.fn(async () => ({ shape: { id: 't', width: 1, height: 1 } }))
    const sleep = vi.fn(async () => {})
    const ui = makeUi(api, {}, sleep)
    await ui.text('p', 'a')
    expect(sleep).toHaveBeenCalledTimes(5)
    await ui.text('p', 'b')
    expect(sleep).toHaveBeenCalledTimes(5)
  })

  it('SRS-34 AC-9: a colour with an alpha part is refused by ui, since Penpot takes 3 or 6 digits', async () => {
    const { ui } = recording()
    await expect(ui.box('p', { shadow: { color: '#00000014' } })).rejects.toThrow('ui.box: option "shadow"')
    await expect(ui.box('p', { fill: '#fff' })).resolves.toBeTruthy()
  })

  it('SRS-34 AC-9: an unknown icon lists the closest names', async () => {
    const { ui } = recording()
    await expect(ui.icon('p', 'hom')).rejects.toThrow(/^ui\.icon: no icon "hom"\. Closest: home, [a-z0-9-]+, [a-z0-9-]+$/)
  })

  it('SRS-34 AC-9: ui is frozen', () => {
    const { ui } = recording()
    expect(Object.isFrozen(ui)).toBe(true)
    for (const f of Object.values(ui)) expect(Object.isFrozen(f)).toBe(true)
    expect(Object.keys(ui)).toEqual(['box', 'text', 'icon', 'frame'])
  })

  it('SRS-34 AC-9: makeUi\'s text runs alone, with api and icons only', async () => {
    const api = recording().api
    // eslint-disable-next-line no-new-func
    const ui = new Function(`return (${makeUi.toString()})`)()(api, UI_ICONS)
    await ui.frame(null, { layout: 'row' })
    await ui.box('p')
    await ui.text('p', 'a')
    await ui.icon('p', 'home')
    await expect(ui.icon('p', 'hom')).rejects.toThrow('Closest')
    await expect(ui.box('p', { nope: 1 })).rejects.toThrow('unknown option')
  })

  it('SRS-34 AC-9: the text of the prefix passes the deny-list scan and has no token SES refuses', () => {
    expect(() => prepareScript(`const make = ${makeUi.toString()};\nreturn 1`, { maxCodeBytes: 1e6 })).not.toThrow()
    const { source } = addUi('return 1', 'ui.icon')
    expect(findSesForbiddenTokens(source)).toEqual([])
    expect(source.split('\n')[0]).toBe('const ui=__pwUi(api,utils.sleep);return (async()=>{return 1')
  })

  it('SRS-34 AC-9: the icons travel only with a script that may draw one', () => {
    expect(addUi('s', 'await ui.box("p")').source).not.toContain('chat-bubble-left')
    expect(addUi('s', 'const u = ui; await u.icon("p", "home")').source).toContain('chat-bubble-left')
  })

  it('SRS-34 AC-9: the ui text has at most 1,200 characters; the list says who has ui', () => {
    expect(UI_PROMPT.length).toBeLessThanOrEqual(1200)
    expect(UI_HELPER_AGENT_IDS.map((id) => getsUi({ id }))).toEqual(UI_HELPER_AGENT_IDS.map(() => true))
    expect(getsUi({ id: 'modifier' })).toBe(false)
  })
})

describe('SRS-34 plan 6.8: the smaller sets', () => {
  const fontApi = (have) => {
    const calls = []
    return {
      calls,
      api: {
        createText: async (args) => {
          calls.push({ ...args })
          if (args.fontWeight !== undefined && !have.includes(args.fontWeight)) {
            throw new Error(`api.createText: error drawing shape text: Error: Font "Source Sans Pro" has no ${args.fontWeight} normal variant. Available: ${have.map((w) => `${w} normal, ${w} italic`).join(', ')}.`)
          }
          return { shape: { id: 't', width: 1, height: 1 } }
        },
        getShape: async () => ({ shape: { id: 't', width: 80, height: 17 } }),
      },
    }
  }

  it('SRS-34 AC-9: from U1 only text and icon are offered, and the prompt names the icons', () => {
    for (const set of UI_SETS.slice(1)) {
      expect(Object.keys(makeUi({}, {}, async () => {}, set))).toEqual(['text', 'icon'])
      setUiSet(set)
      const { prompt, docs, index } = uiTexts()
      expect(prompt.length, set).toBeLessThanOrEqual(1200)
      expect(prompt).toContain('chat-bubble-left')
      expect(`${prompt}${docs}${index}`).not.toMatch(/ui\.(box|frame)|Paint/)
      expect(docs).toContain('ui.text(')
      expect(docs).toContain('ui.icon(')
      expect(docs).toContain('type IconName')
      expect(addUi('s', 'ui.text').source).toContain(`,"${set}")`)
    }
    setUiSet('nonsense')
    expect(uiTexts().prompt).toBe(UI_PROMPT)
  })

  it('SRS-34 AC-9: U2 takes the nearest weight the font has; before it the refusal stands', async () => {
    const u1 = fontApi([400, 700])
    await expect(makeUi(u1.api, {}, async () => {}, 'U1').text('p', 'Hi', { weight: 500 })).rejects.toThrow(/no 500/)
    const u2 = fontApi([400, 700])
    await makeUi(u2.api, {}, async () => {}, 'U2').text('p', 'Hi', { weight: 500 })
    expect(u2.calls.map((c) => c.fontWeight)).toEqual([500, 400])
  })

  it('SRS-34 AC-9: U3 does not wait for a text without width, and works out its height', async () => {
    const waits = []
    const sleep = async (ms) => { waits.push(ms) }
    const ui = makeUi(fontApi([400]).api, {}, sleep, 'U3')
    expect(await ui.text('p', 'One\nTwo', { size: 20 })).toMatchObject({ height: 40, width: undefined })
    expect(await ui.text('p', 'One')).toMatchObject({ height: 14 })
    expect(waits).toEqual([])
    await ui.text('p', 'Wraps', { width: 100 })
    expect(waits.length).toBeGreaterThan(0)
  })
})
