// Registry of SRS-10 plugin handlers: { [queryType]: { run(payload, ctx), gate: meta } }.
// dispatch.js runs every entry through the gate (gate.js). Each area lives in its own module.
import { turnHandlers } from './turnHandlers';
import { pageHandlers } from './pages';

export const API10_HANDLERS = Object.freeze({
  ...turnHandlers,
  ...pageHandlers,
});
