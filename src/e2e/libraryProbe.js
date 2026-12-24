// S-1 research (connected library): can the plugin read the wizard's skill keys in a library
// connected to the open file? The check sends a read-only query through the same bridge the panel
// uses for every other check (ctx.send), which runs in the plugin realm with the same access as the
// agent's skill handlers. It does not use the agent-script engine, so FR-4.13 does not apply.

export async function s1LibraryCheck(ctx) {
  let r;
  try {
    r = await ctx.send(ctx.ClientQueryType.E2E_PROBE_LIBRARY_SKILLS, {});
  } catch (e) {
    return { ok: false, detail: `probe query threw: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (!r?.success) return { ok: false, detail: `probe query failed: ${r?.message ?? r?.payload?.error ?? 'no reply'}` };
  const rows = r.payload?.libraries ?? [];
  if (rows.length === 0) {
    return { manual: true, detail: 'no library is connected to this file: connect E2E-S1-Library in New File 2 (Assets > Libraries) and rerun' };
  }
  const detail = rows
    .map((row) => `${row.name || '(unnamed)'}: ${row.keys} plugin keys, ${row.skills.length} skill(s)${row.skills.map((s) => ` [${s.key} ${s.chars} chars]`).join('')}`)
    .join('; ');
  return { ok: true, detail: `readable; ${detail}` };
}
