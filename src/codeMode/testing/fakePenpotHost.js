// In-process fake of the Penpot plugin host (SRS-3 WP-1.12, L2 integration tests).
//
// createFakePenpotHost(options?) -> host
//   host.sendMessageToPlugin(type, payload, options?)  drop-in for utils/pluginUtils sendMessageToPlugin
//   host.fake       the createFakePenpot() instance (shapes(), calls, history, flags, ...)
//   host.runner     the REAL createScriptRunner over that fake
//   host.sent       log of message types, in order
//   host.install() / host.uninstall()   set / restore globalThis.penpot (the real handlers and the
//                                       stub tools read the global, as inside the plugin)
//
// Routing: SCRIPT_CAPS -> capability report (or `unavailable` reply), SCRIPT_RUN / SCRIPT_ABORT ->
// the real scriptRunner, every other type -> the real dispatchClientQuery (src/plugin/dispatch.js)
// over the fake. Only penpot and the message transport are fakes.
//
// options: { tools?, caps?, unavailable?: boolean | 'throw', runnerDeps? }

import { z } from 'zod';
import { createFakePenpot } from './fakePenpotApi.js';
import { createScriptRunner } from '@/plugin/script/scriptRunner';
import { dispatchClientQuery } from '@/plugin/dispatch';

const SCRIPT_TYPES = new Set(['SCRIPT_CAPS', 'SCRIPT_RUN', 'SCRIPT_ABORT']);

/** Minimal tool set for `api.*`, creating shapes through the global (fake) penpot like the real handlers. */
export function defaultTools() {
  const make = (id, method) => ({
    id,
    createsShapes: ['shape'],
    inputSchema: z.object({ width: z.number().positive().optional(), name: z.string().optional() }),
    function: async ({ width, name }) => {
      const s = globalThis.penpot[method]();
      if (width) s.resize(width, width);
      if (name) s.name = name;
      return { success: true, message: 'ok', payload: { shape: { id: s.id, name: s.name } } };
    },
  });
  return [
    make('create-rectangle', 'createRectangle'),
    make('create-board', 'createBoard'),
    {
      id: 'get-flags',
      inputSchema: z.object({}),
      function: async () => ({ success: true, message: 'ok', payload: { ...globalThis.penpot.flags } }),
    },
  ];
}

export function createFakePenpotHost({ tools, caps, unavailable = false, runnerDeps = {} } = {}) {
  const fake = createFakePenpot();
  const runner = createScriptRunner({ tools: tools || defaultTools(), caps: { evaluator: 'function' }, ...runnerDeps });
  const sent = [];
  let saved;
  let installed = false;

  async function sendMessageToPlugin(type, payload) {
    sent.push(type);
    if (SCRIPT_TYPES.has(type)) {
      if (unavailable === 'throw') throw new Error('plugin bridge down');
      if (unavailable) return { success: false, message: 'plugin not connected', payload: { pluginUnavailable: true } };
    }
    if (type === 'SCRIPT_CAPS') {
      return {
        success: true,
        message: 'caps',
        payload: { evaluator: 'function', fetchRemoved: true, undoBlock: true, waitForSave: true, ...(caps || {}) },
      };
    }
    if (type === 'SCRIPT_RUN') return runner.handleScriptRun(payload);
    if (type === 'SCRIPT_ABORT') return runner.handleScriptAbort(payload);
    return dispatchClientQuery(type, payload);
  }

  return {
    sendMessageToPlugin,
    fake,
    runner,
    sent,
    install() {
      if (installed) return;
      saved = globalThis.penpot;
      globalThis.penpot = fake.penpot;
      installed = true;
    },
    uninstall() {
      if (!installed) return;
      globalThis.penpot = saved;
      installed = false;
    },
  };
}
