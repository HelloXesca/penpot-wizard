/**
 * SRS-34 FR-2: the written greeting of a new chat. No model call.
 */
const NAME_MAX = 80

/** A draft text, for the product owner's review (SRS-34 FR-2.2). */
const fallback = (name) => `I'm ${name}. What would you like to do?`

/** FR-2.1, FR-2.2: the agent's `greeting.en` (or `greeting` as a text), else the fallback with its name. */
export function greetingFor(agent) {
  const written = typeof agent?.greeting === 'string' ? agent.greeting : agent?.greeting?.en
  const text = typeof written === 'string' ? written.trim() : ''
  if (text) return text
  const name = String(agent?.name || agent?.id || 'your assistant').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX)
  return fallback(name)
}
