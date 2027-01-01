// SRS-26 FR-4.3, D-8: the line under a reply that left parts outside the library, and its way into Page check. Kept in
// memory only (D-4.3-1), and counted from one lint of the page made for it (D-4.3-2). Nothing here reaches a model.
import { atom } from 'nanostores';
import { $beautyFile, getSuggestionContext, lintNow, ROW_READ_MS, ROW_TIMEOUT_MS } from '@/stores/beautyLintStore';
import { $activeConversationId, getActiveMessages } from '@/stores/activeConversationStore';
import { $guardrailsV2 } from '@/stores/settingsStore';
import { GUARDRAIL_RULES } from '@/utils/guardrailRules';
import { lintWanted, routeShow } from '@/utils/guardrailRouting';
import { REUSE_LINE_RULES, reuseLeft } from '@/utils/beautySuggestions';
import { effectiveIgnored } from '@/utils/reuseIgnore';
import { isStandaloneMode } from '@/utils/standaloneUtils';

/** message id -> { count, keys, closed } */
export const $reuseLines = atom({});
/** { n, keys }: the line asked for Page check, with the focus on the first of these findings. */
export const $pageCheckRequest = atom(null);

export function closeReuseLine(id) {
  const line = $reuseLines.get()[id];
  if (line) $reuseLines.set({ ...$reuseLines.get(), [id]: { ...line, closed: true } });
}

export function openPageCheck(keys) {
  $pageCheckRequest.set({ n: ($pageCheckRequest.get()?.n ?? 0) + 1, keys });
}

/** The reply of the last turn: the last shown assistant message after the last shown user message. */
function lastReply() {
  const messages = getActiveMessages();
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.hidden) continue;
    if (m.role === 'user') return null;
    if (m.role === 'assistant') return m;
  }
  return null;
}

/** After a turn that ended well. Any failure means no line; returns the id of the message that got one. */
export async function noteReuseLeft({ conversationId }) {
  try {
    if (isStandaloneMode) return;
    const v2 = $guardrailsV2.get();
    if (!lintWanted(v2)) return;
    const rules = GUARDRAIL_RULES
      .filter((r) => REUSE_LINE_RULES.includes(r.id)
        // a weak R-3 (Hint) is never counted here
        && r.reports.some((level) => (r.id !== 'R-3' || level === 'warning') && routeShow(v2, r.id, level)))
      .map((r) => r.id);
    // the reply is taken now: another turn may start while the page is read
    const message = rules.length && $activeConversationId.get() === conversationId ? lastReply() : null;
    if (!message) return;
    const reply = await lintNow({ scope: 'page', rules, readBudgetMs: ROW_READ_MS, timeoutMs: ROW_TIMEOUT_MS, sliced: true }); // SRS-15 NFR-2
    const pageId = reply.scope?.pageId ?? null;
    const context = await getSuggestionContext({ pageId });
    const file = $beautyFile.get();
    const left = reuseLeft(reply.findings, {
      v2: $guardrailsV2.get(), ignored: effectiveIgnored(file.ignored, reply.findings, pageId), dismissed: file.dismissed, context,
    });
    if (!left.length || $activeConversationId.get() !== conversationId) return;
    $reuseLines.set({ ...$reuseLines.get(), [message.id]: { count: left.length, keys: left.map((f) => f.key), closed: false } });
    return message.id;
  } catch {
    // the line is a help only
  }
}
