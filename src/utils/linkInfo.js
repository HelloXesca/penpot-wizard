// PYA VULN-013: what the chat shows about a link before the user opens it.

const textOf = (children) =>
  (Array.isArray(children) ? children : [children])
    .map((c) => (typeof c === 'string' || typeof c === 'number' ? String(c) : ''))
    .join('');

/**
 * { web, host, carriesData, textShowsHost(children) }. carriesData: the address has a query
 * string or a fragment, where data from the conversation could be put.
 */
export function linkInfo(href) {
  let u = null;
  try {
    u = new URL(String(href ?? ''));
  } catch {
    u = null;
  }
  const web = !!u && (u.protocol === 'http:' || u.protocol === 'https:');
  if (!web) return { web: false, host: '', carriesData: false, textShowsHost: () => true };
  const host = u.hostname;
  return {
    web,
    host,
    carriesData: u.search.length > 1 || u.hash.length > 1,
    textShowsHost: (children) => textOf(children).toLowerCase().includes(host.toLowerCase()),
  };
}
