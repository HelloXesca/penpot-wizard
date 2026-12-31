// SRS-25 FR-1.1 to FR-1.4 and FR-1.7: which home counts, on one fixture per file of AC-3.
import { afterEach, beforeEach, describe, it, expect } from 'vitest'
import {
  decideHome, familyOf, homeChoices, homeText, inHome, mixedFile, parseStored, placeKind, storedOf, strayTarget, unitsOf,
} from '../dsHome.js'
import { setRelocationBuilt } from '../relocationSwitch.js'
import { fileOf, names, readFile } from './dsHomeFixtures.js'

const screen = (name, units = []) => ({ name, units, other: 2 })
const decide = (file, stored = file.stored) => decideHome({ ...file, stored })

describe('AC-3: the home of a file', () => {
  it('AC-3: an empty file has the default home, which does not exist', async () => {
    const home = decide(await fileOf([{ name: 'Page 1' }]))
    expect(home).toMatchObject({ reason: 'default', exists: false, choiceLost: false, documentation: null })
    expect(home.places).toEqual([{ pageId: null, pageName: 'Design system', boardId: null, boardName: 'COMPONENTS' }])
    expect(homeText(home)).toBe('Home: board COMPONENTS on page Design system (default)')
  })

  it('AC-3: the default place is found by name, in any case', async () => {
    const file = await fileOf([{ name: 'design system ', boards: [{ name: 'Components' }, { name: 'Documentation', other: 1 }] }])
    const home = decide(file)
    expect(home).toMatchObject({ reason: 'default', exists: true })
    expect(home.places[0]).toMatchObject({ pageId: file.pageIds[0], boardId: file.ids['design system /Components'] })
    expect(home.documentation).toEqual({ pageId: file.pageIds[0], boardId: file.ids['design system /Documentation'] })
  })

  it('AC-3: COMPONENTS beside the screens with 6 units is the file\'s own structure', async () => {
    const file = await fileOf([{
      name: 'Page 1',
      boards: [screen('Home'), { name: 'COMPONENTS', units: names('Button', 6), other: 1 }, { name: 'Design system', other: 3 }],
    }])
    const home = decide(file)
    expect(home).toMatchObject({ reason: 'structure', exists: true })
    expect(home.places).toEqual([{ pageId: file.pageIds[0], pageName: 'Page 1', boardId: file.ids['Page 1/COMPONENTS'], boardName: 'COMPONENTS' }])
    expect(home.documentation).toEqual({ pageId: file.pageIds[0], boardId: file.ids['Page 1/Design system'] })
    expect(homeText(home)).toBe("Home: board COMPONENTS on page Page 1 (this file's own structure)")
  })

  it('AC-3: one page per family is the file\'s own structure, all its boards', async () => {
    const file = await fileOf([
      { name: 'Buttons', boards: [{ name: 'Buttons', units: names('Button', 3) }] },
      { name: 'Forms', boards: [{ name: 'Fields', sections: [names('Input', 2), names('Select', 2)] }] },
    ])
    const home = decide(file)
    expect(home.reason).toBe('structure')
    expect(home.places.map((p) => [p.pageName, p.boardName])).toEqual([['Buttons', 'Buttons'], ['Forms', 'Fields']])
    expect(homeText(home)).toBe("Home: boards Buttons and Fields (this file's own structure)")
  })

  it('AC-3: a page that holds only units and small sections counts as a whole', async () => {
    const file = await fileOf([{
      name: 'Kit', boards: [{ name: 'Buttons', units: names('Button', 2) }, { name: 'Forms', units: names('Input', 2) }], loose: ['Badge'],
    }])
    const home = decide(file)
    expect(home.places).toEqual([{ pageId: file.pageIds[0], pageName: 'Kit', boardId: null, boardName: null }])
    expect(homeText(home)).toBe("Home: page Kit (this file's own structure)")
    expect(file.units.every((u) => inHome(u, home))).toBe(true)
  })

  it('AC-3: mains scattered in screens are no structure: the default', async () => {
    const file = await fileOf([{ name: 'Page 1', boards: ['A', 'B', 'C'].map((n) => screen(n, names(n, 2))) }])
    expect(decide(file)).toMatchObject({ reason: 'default', exists: false })
  })

  it('AC-3: a screen made mostly of mains is a screen', async () => {
    const file = await fileOf([{ name: 'Page 1', boards: [{ name: 'Screen', units: names('Card', 9), other: 1 }] }])
    expect(decide(file).reason).toBe('default')
  })

  it('AC-3: 4 units in a component board are not enough: the default', async () => {
    const file = await fileOf([{ name: 'Page 1', boards: [{ name: 'COMPONENTS', units: names('Button', 4) }] }])
    expect(decide(file).reason).toBe('default')
  })

  it('AC-3: 79% is not enough, 80% is', async () => {
    const at = async (inBoard, inScreen) => decide(await fileOf([{
      name: 'Page 1', boards: [{ name: 'COMPONENTS', units: names('A', inBoard) }, screen('Home', names('B', inScreen))],
    }])).reason
    expect(await at(15, 4)).toBe('default') // 78.9%
    expect(await at(8, 2)).toBe('structure')
  })

  it('AC-3: a variant set is one unit', async () => {
    const file = await fileOf([{ name: 'Page 1', loose: ['Button / A', 'Button / B'] }])
    const before = file.units.length
    file.f.penpot.createVariantFromComponents(file.f.components().map((c) => file.f.penpot.currentPage.getShapeById(c.mainId)))
    const after = await readFile(file.f)
    expect(before).toBe(2)
    expect(after.units).toHaveLength(1)
    expect(after.units[0]).toMatchObject({ family: 'Button', componentIds: expect.arrayContaining([after.items[0].id, after.items[1].id]) })
  })

  it('AC-3: a saved choice wins', async () => {
    const file = await fileOf([
      { name: 'Page 1', boards: [{ name: 'COMPONENTS', units: names('Button', 6) }, { name: 'Forms' }] },
      { name: 'Other' },
    ])
    const board = decide(file, storedOf({ pageId: file.pageIds[0], boardId: file.ids['Page 1/Forms'] }))
    expect(homeText(board)).toBe('Home: board Forms on page Page 1 (your choice)')
    const page = decide(file, storedOf({ pageId: file.pageIds[1], boardId: null }))
    expect(homeText(page)).toBe('Home: page Other (your choice)')
    const byDefault = decide(file, storedOf('default'))
    expect(byDefault).toMatchObject({ reason: 'choice', exists: false })
    expect(homeText(byDefault)).toBe('Home: board COMPONENTS on page Design system (your choice)')
  })

  it('AC-3: a saved choice that was deleted gives the next rule and says so', async () => {
    const file = await fileOf([{ name: 'Page 1', boards: [{ name: 'COMPONENTS', units: names('Button', 6) }] }])
    for (const choice of [{ pageId: 'gone', boardId: null }, { pageId: file.pageIds[0], boardId: 'gone' }]) {
      const home = decide(file, storedOf(choice))
      expect(home).toMatchObject({ reason: 'structure', choiceLost: true })
      expect(homeText(home)).toBe("The place you chose no longer exists. Home: board COMPONENTS on page Page 1 (this file's own structure)")
    }
    expect(homeText(decide(await fileOf([{ name: 'Page 1' }]), storedOf({ pageId: 'gone', boardId: null }))))
      .toBe('The place you chose no longer exists. Home: board COMPONENTS on page Design system (default)')
  })

  it('AC-3 (FR-1.3): the three reasons in words, and several boards', () => {
    const places = ['A', 'B', 'C', 'D', 'E'].map((n) => ({ pageId: n, pageName: n, boardId: n, boardName: n }))
    expect(homeText({ reason: 'structure', places, choiceLost: false })).toBe("Home: boards A, B and 3 more (this file's own structure)")
    for (const [reason, word] of [['default', 'default'], ['choice', 'your choice'], ['structure', "this file's own structure"]]) {
      expect(homeText({ reason, places: places.slice(0, 1) })).toBe(`Home: board A on page A (${word})`)
    }
  })

  it('AC-3 (FR-1.4): a stray goes to the board of its family, else to the fullest', async () => {
    const file = await fileOf([
      { name: 'Buttons', boards: [{ name: 'Buttons', units: names('Button', 3) }] },
      { name: 'Forms', boards: [{ name: 'Forms', units: names('Input', 5) }] },
      { name: 'Screens', boards: [screen('Home', ['Button / Stray', 'Card / Stray'])] },
    ])
    const home = decide(file)
    const unit = (family) => file.units.find((u) => u.top.name === 'Home' && u.family === family)
    expect(strayTarget(unit('Button'), home, file.units).boardName).toBe('Buttons')
    expect(strayTarget(unit('Card'), home, file.units).boardName).toBe('Forms')
  })

  it('AC-3 (FR-1.7): W-1 on the page of the home, W-2 on another page or in a second COMPONENTS board there, W-6 for a system in a file of screens', async () => {
    const file = await fileOf([
      {
        name: 'Design system',
        boards: [{ name: 'COMPONENTS', units: names('Button', 20) }, screen('Home', ['Card']), { name: 'COMPONENTS', units: ['Chip'] }],
        loose: ['Badge'],
      },
      { name: 'Other', loose: ['Tag'] },
    ])
    // by default place, the home is the first COMPONENTS board (as a structure, both boards would be the home)
    const home = decide(file, storedOf('default'))
    const kind = (family) => placeKind(file.units.find((u) => u.family === family), home)
    expect(home.places.map((p) => p.boardName)).toEqual(['COMPONENTS'])
    expect(kind('Button')).toBeNull()
    expect(kind('Card')).toBe('W-1')
    expect(kind('Badge')).toBe('W-1')
    expect(kind('Tag')).toBe('W-2')
    expect(kind('Chip')).toBe('W-2')
    expect(mixedFile(home, file.pages, file.tops, file.units)).toBe(true)
    const library = await fileOf([{
      name: 'Design system',
      boards: [{ name: 'COMPONENTS', units: names('Button', 6) }, { name: 'Documentation', other: 4 }],
      loose: ['Badge'],
    }])
    expect(mixedFile(decide(library), library.pages, library.tops, library.units)).toBe(false)
  })

  it('AC-3: the same file gives the same home', async () => {
    let seed = 25
    const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n
    const shuffle = (list) => list.map((x) => [rnd(1000), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1])
    const reasons = new Set()
    for (let i = 0; i < 300; i++) {
      let n = 0
      const units = () => names(`F${n++}`, rnd(4))
      const file = await fileOf(Array.from({ length: 1 + rnd(3) }, (_, p) => ({
        name: ['Design system', 'Kit', 'Page'][p],
        boards: Array.from({ length: rnd(3) }, (_, b) => ({ name: ['COMPONENTS', 'Board'][b], units: units(), other: rnd(5) === 0 ? 1 : 0 })),
        loose: units(),
      })))
      const home = decide(file)
      reasons.add(home.reason)
      const items = shuffle(file.items)
      const tops = shuffle(file.tops)
      expect(decideHome({ ...file, tops, units: unitsOf(items, tops) })).toEqual(home)
    }
    expect([...reasons].sort()).toEqual(['default', 'structure'])
  })
})

describe('the stored choice and the list', () => {
  it('FR-1.5: the stored choice holds only ids or "default"', () => {
    expect(storedOf({ pageId: 'p', boardId: 'b', pageName: 'x' })).toBe('{"v":1,"home":{"pageId":"p","boardId":"b"}}')
    expect(parseStored(storedOf('default'))).toBe('default')
    expect(parseStored(storedOf({ pageId: 'p', boardId: null }))).toEqual({ pageId: 'p', boardId: null })
    for (const bad of ['', 'x', '{}', '{"v":2,"home":"default"}', '{"v":1,"home":{"pageId":3}}']) expect(parseStored(bad)).toBeNull()
  })

  it('AC-4: the list has the default place first, then each page and its boards, no mains', async () => {
    const file = await fileOf([{ name: 'Page 1', boards: [{ name: 'Forms' }], loose: ['Badge'] }])
    expect(homeChoices(file.pages, file.units).map((c) => c.label))
      .toEqual(['Default place: board COMPONENTS on page Design system', 'Page Page 1', 'Board Forms on page Page 1', 'Page Page 2'])
  })

  it('§4: the family is the first part of the path, else the name', () => {
    expect(familyOf('Button / Small', 'Primary')).toBe('Button')
    expect(familyOf('', 'Badge')).toBe('Badge')
  })
})

describe('SRS-25 FR-1.1: a component is never a component board', () => {
  beforeEach(() => setRelocationBuilt(true))
  afterEach(() => setRelocationBuilt(false))
  const pages = [{ id: 'p1', name: 'Design system', boards: [{ id: 'main', name: 'Components' }] }]
  const at = (top) => ({ id: top, name: top === 'main' ? 'Components' : top, type: 'board', pageId: 'p1', units: 0, other: 1, cut: false })

  it('AC-3: a main or a set named Components on the default page is not the default home', () => {
    const units = [{ id: 'main', componentIds: ['c'], family: 'Components', top: { id: 'p1', name: 'Design system', type: 'page', pageId: 'p1' } }]
    for (const stored of ['', storedOf('default')]) {
      const home = decideHome({ stored, pages, units, tops: [] })
      expect(home.places[0].boardId).toBeNull()
      expect(home.exists).toBe(false)
    }
  })

  it('AC-3: components inside a main named Components make no structure of it', () => {
    const units = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, componentIds: [id], family: 'F', top: at('main') }))
    const main = { id: 'main', componentIds: ['m'], family: 'Components', top: at('main') }
    expect(decideHome({ stored: '', pages, units: [...units, main], tops: [at('main')] }).reason).toBe('default')
  })
})

describe('SRS-25 FR-1.2: a chosen board that became a component', () => {
  beforeEach(() => setRelocationBuilt(true))
  afterEach(() => setRelocationBuilt(false))
  const pages = [{ id: 'p1', name: 'Design system', boards: [{ id: 'kit', name: 'COMPONENTS' }, { id: 'was', name: 'Card' }] }]
  const units = [{ id: 'was', componentIds: ['c'], family: 'Card', top: { id: 'p1', name: 'Design system', type: 'page', pageId: 'p1' } }]

  it('AC-3: the next rule applies, with its own words; a board that is gone keeps the old ones', () => {
    const home = decideHome({ stored: storedOf({ pageId: 'p1', boardId: 'was' }), pages, units, tops: [] })
    expect(home).toMatchObject({ reason: 'default', choiceLost: 'component', places: [{ boardId: 'kit' }] })
    expect(homeText(home)).toBe('The place you chose is now a component. Home: board COMPONENTS on page Design system (default)')
    const gone = decideHome({ stored: storedOf({ pageId: 'p1', boardId: 'no' }), pages, units, tops: [] })
    expect(gone.choiceLost).toBe(true)
    expect(homeText(gone)).toBe('The place you chose no longer exists. Home: board COMPONENTS on page Design system (default)')
  })
  it('with relocation switched off the choice stands, as in part 2', () => {
    setRelocationBuilt(false)
    const home = decideHome({ stored: storedOf({ pageId: 'p1', boardId: 'was' }), pages, units, tops: [] })
    expect(home).toMatchObject({ reason: 'choice', choiceLost: false, places: [{ boardId: 'was' }] })
    const main = [{ ...units[0], id: 'kit' }]
    expect(decideHome({ stored: '', pages, units: main, tops: [] })).toMatchObject({ exists: true, places: [{ boardId: 'kit' }] })
  })
})
