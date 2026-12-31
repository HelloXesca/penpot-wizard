/**
 * SRS-23 FR-1.8, FR-4.3, package C (plan 3.2 C5): the files under comments/ of a source, one per
 * thread. Pure. Authors and text go through stripInvisible; block delimiters are escaped on output.
 * A text's further lines are indented, so that they cannot pass for fields.
 */
import { stripInvisible } from '@/skills/text';
import { oneLine } from './render.js';

function commentLines({ author, text, cut }) {
  const [first, ...rest] = stripInvisible(text).split(/\r\n|\r|\n/);
  const end = cut ? [`    … (text cut, ${cut} characters)`] : [];
  return [`- ${oneLine(author) || 'unknown'}: ${first}`, ...rest.map((l) => `    ${l}`), ...end];
}

function render(thread, sourceName) {
  const [first, ...newest] = thread.comments;
  const left = (thread.total ?? thread.comments.length) - thread.comments.length;
  const gap = left > 0 ? [`    … (${left} comments left out here: the first and the newest ${newest.length} are shown)`] : [];
  return [
    `# Comment ${thread.seq}`,
    `id: ${thread.seq}   type: comment thread   source: ${oneLine(sourceName)}`,
    `resolved: ${thread.resolved ? 'yes' : 'no'}`,
    // D-14: the page and the board only when Penpot tells them; said, or a model guesses the page.
    thread.page === undefined ? 'page: not known' : `page: ${oneLine(thread.page)}`,
    ...(thread.board === undefined ? [] : [`board: ${oneLine(thread.board)}`]),
    ...(thread.old ? ['not read again in this turn: these comments are from an earlier read'] : []), // draft
    `comments: ${thread.total ?? thread.comments.length}`,
    ...(first ? commentLines(first) : []),
    ...gap,
    ...newest.flatMap(commentLines),
  ].join('\n') + '\n';
}

/**
 * @param {import('./source.js').ProjectSource} source its `comments`, when read
 * @param {string} root the root of the source, "/project"
 * @returns {{ rel: string, path: string, text: string, size: number, id: string, type: string, name: string }[]}
 */
export function commentEntries(source, root) {
  return (source.comments ?? []).map((thread) => {
    const rel = `comments/${thread.seq}.md`;
    const text = render(thread, source.name);
    return { rel, path: `${root}/${rel}`, text, size: text.length, id: String(thread.seq), type: 'comment thread', name: `Comment ${thread.seq}` };
  });
}
