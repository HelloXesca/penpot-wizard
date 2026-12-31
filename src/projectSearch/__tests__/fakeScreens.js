// A fake Penpot file with pages and layers, for the screens tests. A layer's id is its name.
export const rect = (name) => ({ id: name, name, type: 'rectangle' })
export const text = (name, characters) => ({ id: name, name, type: 'text', characters })
export const group = (name, children) => ({ id: name, name, type: 'group', children })
export const board = (id, name, children) => ({ id, name, type: 'board', children })

/** pages: [{ id, name, top }]; they can be changed afterwards through currentFile.pages. */
export function fakeFile(pages) {
  return {
    currentFile: {
      id: 'f1',
      name: 'Checkout',
      revn: 1,
      pages: pages.map(({ id, name, top }) => ({ id, name, root: { children: top } })),
    },
  }
}
