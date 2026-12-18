// MUST be the first import of plugin.js (SRS-3 FR-4.7, WP-1.6).
//
// zod v4 compiles a fast path for object schemas with the global Function
// constructor, lazily on the first parse. hardenRealm() deletes that global,
// after which every tool schema would throw "Function is not defined". Running
// zod jitless (slightly slower, same results) removes the dependency. zod
// reads `globalThis.__zod_globalConfig` when its core module is evaluated, so
// this has to run before any module that imports zod.
//
// No SES-rejected token classes in this file.

const g = globalThis;
if (!g.__zod_globalConfig || typeof g.__zod_globalConfig !== 'object') g.__zod_globalConfig = {};
g.__zod_globalConfig.jitless = true;

export const ZOD_JITLESS = true;
