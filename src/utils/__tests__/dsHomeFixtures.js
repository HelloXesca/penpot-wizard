// SRS-25 AC-3: the files of the home rule, built in the fake Penpot and read with the plugin's own reads.
import { createFakePenpot10 } from '../../plugin/api10/testing/fakePenpot10.js'
import { dispatchClientQuery } from '../../plugin/dispatch.js'
import { ClientQueryType as T } from '../../types/types.js'
import { unitsOf } from '../dsHome.js'

/**
 * `pages`: [{ name, boards: [{ name, units, other, sections }], loose: [names] }]. `units` are component names,
 * `other` a number of rectangles, `sections` further boards inside the board, each a list of component names.
 */
export function buildFile(pages, options) {
  const f = createFakePenpot10(options)
  const penpot = f.penpot
  const made = pages.map((spec, i) => {
    if (i >= f.pages().length) penpot.createPage()
    const id = f.pages()[i].id
    penpot.currentFile.pages[i].name = spec.name
    return { id, spec }
  })
  const view = (pageId, id) => penpot.currentFile.pages.find((p) => p.id === pageId).getShapeById(id)
  const ids = {}
  for (const { id: pageId, spec } of made) {
    f.setActivePage(pageId)
    const main = (shapeId, name) => {
      f.record(shapeId).name = name
      penpot.library.local.createComponent([view(pageId, shapeId)])
      ids[name] = shapeId
    }
    for (const board of spec.boards ?? []) {
      const boardId = f.shapeOn(pageId, 'board', { name: board.name })
      ids[`${spec.name}/${board.name}`] = boardId
      for (const name of board.units ?? []) main(f.childOf(boardId, 'board'), name)
      for (const names of board.sections ?? []) {
        const section = f.childOf(boardId, 'board', { name: 'Section' })
        for (const name of names) main(f.childOf(section, 'board'), name)
      }
      for (let i = 0; i < (board.other ?? 0); i++) f.childOf(boardId, 'rect')
    }
    for (const name of spec.loose ?? []) main(f.shapeOn(pageId, 'board'), name)
  }
  f.setActivePage(made[0].id)
  return { f, ids, pageIds: made.map((p) => p.id) }
}

/** What the panel has of a file: stored, pages, units and tops. */
export async function readFile(f) {
  const before = globalThis.penpot
  globalThis.penpot = f.penpot
  try {
    const ask = async (payload) => (await dispatchClientQuery(T.READ_DS, { fromPanel: true, ...payload })).payload
    const home = await ask({ part: 'home', workMs: 60000 })
    const places = await ask({ part: 'places', workMs: 60000 })
    return { stored: home.stored, pages: home.pages, tops: places.tops, items: places.items, units: unitsOf(places.items, places.tops) }
  } finally {
    globalThis.penpot = before
  }
}

export const fileOf = async (pages) => {
  const built = buildFile(pages)
  return { ...built, ...(await readFile(built.f)) }
}

export const names = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix} / ${i + 1}`)
