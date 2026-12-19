// PYA VULN-010: the plugin's messages reach the UI iframe from its parent window (Penpot relays
// penpot.ui.sendMessage). Messages from any other window, such as another frame or an opener,
// are ignored. Run outside a frame (standalone dev, tests) the UI has no parent, and accepts
// messages its own window dispatches.
export function isFromPluginHost(event) {
  if (typeof window === 'undefined' || !event) return false;
  const framed = window.parent && window.parent !== window;
  if (framed) return event.source === window.parent;
  return event.source == null || event.source === window;
}
