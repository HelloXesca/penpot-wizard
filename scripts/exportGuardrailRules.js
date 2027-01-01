/* eslint-disable no-console */
// SRS-20 FR-13.3: writes guardrail-rules.json, the facts of the 43 guardrail rules for the website.
//
//   node scripts/exportGuardrailRules.js [out.json] [--stdout] [--help]
//
// The content comes from src/utils/guardrailExport.js (registry, tolerances, question set, and the real block
// formatters run on fixture findings). This script adds { plugin: { commit } }; the version is a hash of the
// content alone, so a new commit does not change it. Default output: <repo>/guardrail-rules.json (git-ignored).
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const HELP = `Usage: node scripts/exportGuardrailRules.js [out.json] [--stdout] [--help]
Writes the guardrail rules for the website. Default output: guardrail-rules.json in the repo root.
  --stdout  print the JSON instead of writing a file`;

export function parseArgs(argv) {
  const opts = { out: path.join(root, 'guardrail-rules.json'), stdout: false, help: false };
  let explicit = false;
  for (const a of argv) {
    if (a === '--stdout') opts.stdout = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (a.startsWith('-')) throw new Error(`unknown argument: ${a}`);
    else if (explicit) throw new Error(`only one output path is allowed: ${a}`);
    else { opts.out = path.resolve(a); explicit = true; }
  }
  return opts;
}

/** The HEAD commit of the repo ('<sha>-dirty' with uncommitted changes), or 'unknown' when git cannot say. */
export function gitCommit(cwd = root) {
  const git = (args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    const sha = git(['rev-parse', 'HEAD']).trim();
    if (!sha) return 'unknown';
    return git(['status', '--porcelain']).trim() ? `${sha}-dirty` : sha;
  } catch {
    return 'unknown';
  }
}

/** { version, plugin: { commit }, ...rest } as 2-space JSON with a final newline. */
export function serialize(exp, commit) {
  const { version, ...rest } = exp;
  return `${JSON.stringify({ version, plugin: { commit }, ...rest }, null, 2)}\n`;
}

export function writeExport({ out, text }) {
  writeFileSync(out, text);
  return out;
}

/** Loads buildGuardrailExport through vite, so the plugin modules resolve like in the app. Returns { build, close }. */
export async function loadBuilder(rootDir = root) {
  const { createServer } = await import('vite');
  const vite = await createServer({
    root: rootDir,
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  const mod = await vite.ssrLoadModule('/src/utils/guardrailExport.js');
  // the website describes main, where moving components is off: its button is never named there (SRS-37 FR-1.3)
  (await vite.ssrLoadModule('/src/utils/relocationSwitch.js')).setRelocationBuilt(false);
  return { build: mod.buildGuardrailExport, close: () => vite.close() };
}

export async function main(argv = process.argv.slice(2)) {
  const args = parseArgs(argv);
  if (args.help) {
    console.log(HELP);
    return;
  }
  const { build, close } = await loadBuilder(root);
  try {
    const exp = build();
    const text = serialize(exp, gitCommit(root));
    if (args.stdout) process.stdout.write(text);
    else {
      writeExport({ out: args.out, text });
      console.error(`wrote ${args.out} (version ${exp.version}, ${exp.rules.length} rules)`);
    }
  } finally {
    await close();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
