// Table and JSON output for the AC-2 benchmark (SRS-3 WP-3.3). Pure functions, no I/O, no secrets.

const fmt = (v, d = 0) => (v === null || v === undefined ? '-' : typeof v === 'number' ? v.toFixed(d) : String(v));
const pad = (s, n) => String(s).padEnd(n);

export function formatTable(report) {
  const head = ['task', 'mode', 'runs', 'pass', 'steps', 'in tok', 'out tok', 'wall ms', 'tool calls', 'shapes', 'errs'];
  const rows = report.aggregates.map((a) => [
    a.task, a.mode, a.runs, `${Math.round(a.passRate * 100)}%`, fmt(a.medianSteps, 1), fmt(a.medianInputTokens),
    fmt(a.medianOutputTokens), fmt(a.medianWallMs), fmt(a.medianToolCalls, 1), fmt(a.medianShapes), a.errors,
  ]);
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
  const line = (r) => r.map((c, i) => pad(c, widths[i])).join('  ');
  const out = [line(head), widths.map((w) => '-'.repeat(w)).join('  '), ...rows.map(line)];
  if (report.comparison.length) {
    out.push('', 'classic / code ratios (AC-2 target: round trips >= 3x)');
    out.push(['task', 'steps', 'in tok', 'total tok', 'wall time'].map((h, i) => pad(h, i ? 10 : 22)).join(' '));
    for (const c of report.comparison) {
      out.push([c.task, fmt(c.stepsRatio, 2) + 'x', fmt(c.inputTokensRatio, 2) + 'x', fmt(c.totalTokensRatio, 2) + 'x', fmt(c.wallTimeRatio, 2) + 'x']
        .map((x, i) => pad(x, i ? 10 : 22)).join(' '));
    }
  }
  const failures = report.runs.filter((r) => !r.passed);
  if (failures.length) {
    out.push('', 'failed runs');
    for (const r of failures) out.push(`- ${r.task} ${r.mode} run ${r.run}: ${r.error || r.failedChecks.slice(0, 3).join('; ')}`);
  }
  out.push('', `estimated spend: ${report.meta.estimatedSpendUsd} USD (budget ${report.meta.budgetUsd} USD)${report.meta.aborted ? ` ABORTED: ${report.meta.aborted}` : ''}`);
  return out.join('\n');
}

export function toJson(report, extra = {}) {
  return JSON.stringify({ generatedAt: new Date().toISOString(), ...extra, ...report }, null, 2);
}
