/**
 * SRS-23 FR-1.8, FR-4.3, package B (plan 3.2 B3): the files under pages/ of a source, one per board
 * and one for the top-level layers of a page that are not boards. Pure. Text from the design goes
 * through stripInvisible (oneLine); block delimiters are escaped on output.
 */
import { escapeName, uniquePaths } from './paths.js';
import { oneLine } from './render.js';

export const LOOSE_NAME = '_loose layers';
const LOOSE_TITLE = 'Layers outside any board';

/** One line per layer, indented by its depth from `base`. */
function layerLine(node, base) {
  const cut = node.cut ? ` … (text cut, ${node.cut} characters)` : '';
  const text = node.text === undefined ? '' : `: "${oneLine(node.text)}"${cut}`;
  return `${'  '.repeat(Math.max(0, node.depth - base))}- ${oneLine(node.name)} (${oneLine(node.type)})${text}`;
}

const fileText = (title, fields, nodes, base) =>
  [`# ${title}`, ...fields, `layers: ${nodes.length}`, ...nodes.map((n) => layerLine(n, base))].join('\n') + '\n';

const pageFolderNames = (pages) => uniquePaths(pages.map((p) => ({ id: p.id, base: escapeName(p.name) })));

/** The folder of every page, also of one with no file. */
export function screenFolders(source, root) {
  return [...pageFolderNames(source.pages ?? []).values()].map((name) => `${root}/pages/${name}`);
}

/**
 * @param {import('./source.js').ProjectSource} source its `pages`, when read
 * @param {string} root the root of the source, "/project"
 * @returns {{ rel: string, path: string, text: string, size: number, id: string, type: string, name: string }[]}
 */
export function screenEntries(source, root) {
  const pages = source.pages ?? [];
  const folders = pageFolderNames(pages);
  const from = oneLine(source.name);
  const out = [];
  for (const page of pages) {
    const add = (file, text, id, type, name) => {
      const rel = `pages/${folders.get(page.id)}/${file}.md`;
      out.push({ rel, path: `${root}/${rel}`, text, size: text.length, id, type, name });
    };
    // The loose name is taken whether or not the page has loose layers, so that a board of that name
    // keeps its path when one appears.
    // Two boards with one id keep two files.
    const used = new Set();
    const boards = page.boards.map((b, i) => {
      const id = used.has(b.id) ? `${b.id}:${i}` : b.id;
      used.add(id);
      return { id, base: escapeName(b.name), board: b };
    });
    const names = uniquePaths([...boards, { id: '', base: LOOSE_NAME }]);
    const pageLine = `page: ${oneLine(page.name)}`;
    for (const { id: key, board } of boards) {
      const fields = [`id: ${oneLine(board.id)}   type: screen   source: ${from}`, pageLine];
      add(names.get(key), fileText(oneLine(board.name), fields, board.nodes, 1), board.id, 'screen', board.name);
    }
    if (page.loose.length) {
      const fields = [`type: loose layers   source: ${from}`, pageLine];
      add(LOOSE_NAME, fileText(LOOSE_TITLE, fields, page.loose, 0), page.id, 'loose layers', LOOSE_TITLE);
    }
  }
  return out;
}
