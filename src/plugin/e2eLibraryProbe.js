// E2E-only (answered only in the e2e build, see dispatch.js). S-1 research: which skill keys can
// the plugin read in libraries connected to the open file? Runs in the plugin realm, the same place
// as the skill handlers, so it has the same access as the agent's skill queries.
// Read-only: returns key names and value lengths, never the skill text.
import { SKILLS_NAMESPACE, SKILL_KEY_PREFIX } from './skillHandlers';

/** One row per connected library: name, plugin-data key count, and the non-empty skill keys with their lengths. */
export function summarizeLibraries(libs) {
  return libs.map((lib) => {
    const keys = Array.from(lib.getSharedPluginDataKeys(SKILLS_NAMESPACE) ?? []);
    // a value of '' counts as missing (the plugin API cannot delete a key)
    const skills = keys
      .filter((key) => key.startsWith(SKILL_KEY_PREFIX))
      .map((key) => ({ key, chars: String(lib.getSharedPluginData(SKILLS_NAMESPACE, key) ?? '').length }))
      .filter((s) => s.chars > 0);
    return { name: String(lib.name ?? ''), keys: keys.length, skills };
  });
}

export function handleProbeLibrarySkills(_payload, pp) {
  const p = pp ?? globalThis.penpot;
  try {
    const libs = Array.from(p?.library?.connected ?? []);
    return {
      success: true,
      message: `Read ${libs.length} connected librar${libs.length === 1 ? 'y' : 'ies'}`,
      payload: { libraries: summarizeLibraries(libs) },
    };
  } catch (e) {
    return { success: false, message: `library read threw: ${e instanceof Error ? e.message : String(e)}` };
  }
}
