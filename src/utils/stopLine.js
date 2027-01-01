// The line under an answer that the user stopped.
export const STOPPED_LINE = '⚠️ _Stopped by you._'

// Chats saved before kept it wrapped in JSON when the turn did not stop in time: shown as the line it was.
const WRAPPED = JSON.stringify({ text: STOPPED_LINE })
export const shownContent = (content) => (content === WRAPPED ? STOPPED_LINE : content)
