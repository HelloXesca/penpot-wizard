// PYA VULN-005: set-image-from-url makes Penpot's server download a URL the model chose. Text in
// the file (comments, layer names) could steer that URL to an attacker's server with data in it.
// Known image hosts and URLs the user typed go through; any other host needs the user's OK.

/** Image hosts that serve public images and do not hand request logs to whoever links to them. */
export const KNOWN_IMAGE_HOSTS = [
  'images.unsplash.com',
  'plus.unsplash.com',
  'images.pexels.com',
  'cdn.pixabay.com',
  'upload.wikimedia.org',
  'raw.githubusercontent.com',
  'picsum.photos',
  'fastly.picsum.photos',
  'placehold.co',
  'i.imgur.com',
];

const parse = (url) => {
  try {
    return new URL(String(url));
  } catch {
    return null;
  }
};

/** http or https only. */
export const isWebUrl = (url) => ['http:', 'https:'].includes(parse(url)?.protocol);

/** True when the URL's host is a known image host (the host itself, not a lookalike). */
export function isKnownImageHost(url) {
  const u = parse(url);
  if (!u || u.protocol !== 'https:' || u.username || u.password) return false;
  return KNOWN_IMAGE_HOSTS.includes(u.hostname.toLowerCase());
}

/** True when the user's own message contains this exact URL. */
export function userTypedUrl(url, userText) {
  const want = String(url ?? '').trim();
  return want.length > 0 && String(userText ?? '').includes(want);
}

/** The text of the latest user message in a message list. */
export function lastUserText(messages = []) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m?.role === 'user' && !m.hidden) return typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '');
  }
  return '';
}

/** 'allow' | 'ask' | 'refuse' for one image URL. */
export function imageUrlDecision(url, userText) {
  if (!isWebUrl(url)) return 'refuse';
  if (userTypedUrl(url, userText) || isKnownImageHost(url)) return 'allow';
  return 'ask';
}

export const hostOf = (url) => parse(url)?.hostname ?? String(url);
