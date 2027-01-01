// Registry of SRS-10 plugin handlers: { [queryType]: { run(payload, ctx), gate: meta } }.
// dispatch.js runs every entry through the gate (gate.js). Each area lives in its own module.
import { turnHandlers } from './turnHandlers';
import { pageHandlers } from './pages';
import { exportHandlers } from './exportCode';
import { componentHandlers } from './components';
import { tokenThemeHandlers } from './tokenThemes';
import { approvalHandlers } from './approvalTarget';
import { versionHandlers } from './versions';
import { commentHandlers } from './comments';
import { viewportHandlers } from './viewport';
import { libraryHandlers } from './library';
import { designSystemHandlers } from './designSystem';
import { shapeHandlers10 } from './shapes';
import { prototypeHandlers } from './prototype';
import { fixHandlers } from '../fixHandlers';
import { planHandlers } from '../planWrite';
import { moveHandlers } from '../moveHandlers';

export const API10_HANDLERS = Object.freeze({
  ...turnHandlers,
  ...pageHandlers,
  ...exportHandlers,
  ...componentHandlers,
  ...tokenThemeHandlers,
  ...approvalHandlers,
  ...versionHandlers,
  ...commentHandlers,
  ...viewportHandlers,
  ...libraryHandlers,
  ...designSystemHandlers,
  ...shapeHandlers10,
  ...prototypeHandlers,
  ...fixHandlers,
  ...planHandlers,
  ...moveHandlers,
});
