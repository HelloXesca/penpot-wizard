// Controlled model/provider errors.
//
// Provider failures (spend limit, quota, bad key, rate limit, context overflow, outages) used to reach
// the chat as a raw "Error: ..." string and, in the E2E harness, as a normal answer (ok: true).
// classifyModelError turns any thrown value or message into a stable shape:
//   { type, retryable, message, userMessage }
// `type` is one of MODEL_ERROR_TYPES; `message` is the redacted provider text; `userMessage` is a short,
// actionable sentence for the chat. No secrets (API keys, org or project ids) are kept.

export const MODEL_ERROR_TYPES = Object.freeze([
  'SpendLimit',
  'QuotaExceeded',
  'AuthError',
  'RateLimit',
  'ContextWindow',
  'ProviderUnavailable',
  'Network',
  'Aborted',
  'Unknown',
]);

const USER_MESSAGES = {
  SpendLimit: 'The API key has reached its spend limit. Raise the limit or use another key in Settings, then try again.',
  QuotaExceeded: 'The provider account has no remaining quota or credit. Add credit or use another key in Settings.',
  AuthError: 'The provider rejected the API key. Check the key in Settings.',
  RateLimit: 'The provider is rate limiting requests. Wait a moment and try again.',
  ContextWindow: 'The conversation is too long for this model. Start a new conversation or pick a model with a larger context window.',
  ProviderUnavailable: 'The provider is temporarily unavailable. Try again in a moment.',
  Network: 'The request could not reach the provider. Check the connection and try again.',
  Aborted: 'The request was cancelled.',
  Unknown: 'The model request failed.',
};

const RETRYABLE = new Set(['RateLimit', 'ProviderUnavailable', 'Network']);

/** Removes anything that looks like a secret or an account identifier. */
export function redactProviderText(text) {
  return String(text ?? '')
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[redacted-key]')
    .replace(/Bearer\s+[A-Za-z0-9._-]{8,}/gi, 'Bearer [redacted]')
    .replace(/\b(org|proj|key)[-_][A-Za-z0-9]{8,}/g, '[redacted-id]')
    .replace(/(target_org_id|target_project_id)=[^&\s"']+/g, '$1=[redacted-id]');
}

const textOf = (err) => {
  if (err == null) return '';
  if (typeof err === 'string') return err;
  const parts = [err.message];
  const data = err.data?.error;
  if (data) parts.push(data.message, data.code, data.type);
  if (typeof err.responseBody === 'string') parts.push(err.responseBody.slice(0, 600));
  if (err.cause?.message) parts.push(err.cause.message);
  return parts.filter(Boolean).join(' | ');
};

export function classifyModelError(err) {
  const raw = textOf(err);
  const text = raw.toLowerCase();
  const status = Number(err?.statusCode ?? err?.status ?? err?.data?.error?.status);
  const code = String(err?.data?.error?.code ?? '').toLowerCase();

  let type = 'Unknown';
  if (err?.name === 'AbortError' || /\baborted?\b|cancell?ed/.test(text)) type = 'Aborted';
  else if (/spend limit|spending limit|budget (limit|exceeded)|reached its configured/.test(text)) type = 'SpendLimit';
  else if (code === 'insufficient_quota' || /insufficient[_ ]quota|exceeded your current quota|billing|out of credit|no credit/.test(text)) type = 'QuotaExceeded';
  else if (status === 401 || status === 403 || /invalid api key|incorrect api key|unauthori[sz]ed|authentication/.test(text)) type = 'AuthError';
  else if (/context[_ ]length|context window|maximum context|too many tokens|input exceeds/.test(text) || code === 'context_length_exceeded') type = 'ContextWindow';
  else if (status === 429 || /rate.?limit|too many requests/.test(text)) type = 'RateLimit';
  else if (status >= 500 || /overloaded|temporarily unavailable|service unavailable|server error|internal error|processing your request/.test(text)) type = 'ProviderUnavailable';
  else if (/failed to fetch|network|econnreset|enotfound|etimedout|fetch failed|socket hang up/.test(text)) type = 'Network';

  return {
    type,
    retryable: RETRYABLE.has(type),
    message: redactProviderText(raw).slice(0, 500),
    userMessage: USER_MESSAGES[type],
  };
}

/** Text shown in the chat: the actionable sentence, with the provider detail only when the type is unknown. */
export function formatModelErrorForChat(info) {
  return info.type === 'Unknown' && info.message
    ? `${info.userMessage} ${info.message}`.trim()
    : info.userMessage;
}
