// SVG import filter (SRS-10 FR-6.6, NFR-4). Penpot would run nothing from an SVG, but scripts,
// event handlers and external references have no place in a design, and an external reference
// could make the browser or the Penpot server fetch a URL. Anything listed here is refused.
//
// findSvgProblems(svg) -> string[]  (empty when the SVG may be imported)

const SCRIPT_RE = /<\s*(?:[\w-]+:)?script\b/i;
const EVENT_ATTR_RE = /[\s/"'](?:[\w-]+:)?(on[a-z][\w-]*)\s*=/gi;
const HREF_RE = /[\s/"']((?:[\w-]+:)?href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi;
const URL_RE = /url\(\s*(['"]?)([^'")]*)\1\s*\)/gi;
const LOCAL_REF_RE = /^#[\w.:-]+$/;

export function findSvgProblems(svg) {
  const text = String(svg ?? '');
  const problems = [];
  if (!/<\s*svg\b/i.test(text)) problems.push('no <svg> element');
  if (SCRIPT_RE.test(text)) problems.push('a <script> element');
  if (/<!\s*(?:DOCTYPE|ENTITY)/i.test(text)) problems.push('a DOCTYPE or ENTITY declaration');
  if (/<\s*(?:[\w-]+:)?foreignObject\b/i.test(text)) problems.push('a <foreignObject> element');
  if (/@import\b/i.test(text)) problems.push('a CSS @import');

  // attributes are only looked for inside tags, so text content cannot trip the checks
  const tags = (text.match(/<(?:[^>"']|"[^"]*"|'[^']*')*(?:>|$)/g) ?? []).join(' ');
  const events = new Set();
  for (const m of tags.matchAll(EVENT_ATTR_RE)) events.add(m[1].toLowerCase());
  if (events.size) problems.push(`event attributes (${[...events].join(', ')})`);

  const hrefs = new Set();
  for (const m of tags.matchAll(HREF_RE)) {
    const value = (m[2] ?? m[3] ?? m[4] ?? '').trim();
    if (!LOCAL_REF_RE.test(value)) hrefs.add(`${m[1]}="${value.slice(0, 60)}"`);
  }
  if (hrefs.size) problems.push(`links to anything but a local #id (${[...hrefs].join(', ')})`);

  const urls = new Set();
  for (const m of text.matchAll(URL_RE)) {
    const value = (m[2] ?? '').trim();
    if (!LOCAL_REF_RE.test(value)) urls.add(`url(${value.slice(0, 60)})`);
  }
  if (urls.size) problems.push(`external url() references (${[...urls].join(', ')})`);

  return problems;
}
