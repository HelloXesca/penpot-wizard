#!/usr/bin/env node
// AC-2 benchmark (SRS-3 WP-3.3): classic tools vs code mode on the same drawing tasks, real AI SDK
// ToolLoopAgent, in-memory fake Penpot host.
//
//   node scripts/benchmarkCodeMode.js [--tasks a,b] [--modes classic,code] [--runs N]
//        [--model gpt-4o-mini] [--max-steps 25] [--budget-usd 1.5] [--dry-run]
//
// --dry-run uses a scripted offline model (no network, no key, no .env access).
// Without it the OpenAI key is read ONLY from process.env.OPENAI_API_KEY, falling back to
// process.loadEnvFile('.env') and process.env.APIKEY_OPENAI. The key is never printed, logged or written.
// Results: table on stdout and benchmark-results/<timestamp>.json.

import { createServer } from 'vite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function parseArgs(argv) {
  const opts = { dryRun: false };
  const valueFlags = { '--tasks': 'tasks', '--modes': 'modes', '--runs': 'runs', '--model': 'model', '--max-steps': 'maxSteps', '--budget-usd': 'budgetUsd' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--help' || a === '-h') opts.help = true;
    else if (valueFlags[a]) {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      opts[valueFlags[a]] = argv[++i];
    } else throw new Error(`unknown argument: ${a}`);
  }
  return opts;
}

const HELP = `Usage: node scripts/benchmarkCodeMode.js [--tasks a,b] [--modes classic,code] [--runs N] [--model gpt-4o-mini]
       [--max-steps 25] [--budget-usd 1.5] [--dry-run]`;

function loadOpenAiKey() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  try {
    process.loadEnvFile('.env'); // Node 20.12+; loads into process.env, prints nothing
  } catch {
    // no .env file: fall through
  }
  return process.env.OPENAI_API_KEY || process.env.APIKEY_OPENAI || '';
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(HELP);
    return;
  }

  const vite = await createServer({
    root,
    configFile: false,
    logLevel: 'error',
    appType: 'custom',
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: {
      alias: [
        // same alias as vite.config.plugin.js: tools run in-realm over the fake host
        { find: '@/utils/pluginUtils', replacement: path.join(root, 'src/plugin/inRealmPluginUtils.js') },
        { find: '@', replacement: path.join(root, 'src') },
      ],
    },
  });

  let exitCode = 0;
  let secret = '';
  try {
    const harness = await vite.ssrLoadModule('/src/codeMode/benchmark/harness.js');
    const tasksMod = await vite.ssrLoadModule('/src/codeMode/benchmark/tasks.js');
    const reportMod = await vite.ssrLoadModule('/src/codeMode/benchmark/report.js');
    const { DEFAULTS, MODES, PRICES, runBenchmark, redact } = harness;

    const tasks = args.tasks ? args.tasks.split(',').map((s) => s.trim()).filter(Boolean) : tasksMod.TASK_IDS;
    const modes = args.modes ? args.modes.split(',').map((s) => s.trim()).filter(Boolean) : MODES;
    for (const t of tasks) if (!tasksMod.getTask(t)) throw new Error(`unknown task "${t}". Known: ${tasksMod.TASK_IDS.join(', ')}`);
    for (const m of modes) if (!MODES.includes(m)) throw new Error(`unknown mode "${m}". Known: ${MODES.join(', ')}`);
    const num = (v, def, name, { min, max, int }) => {
      if (v === undefined) return def;
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) throw new Error(`${name} must be ${int ? 'an integer ' : 'a number '}between ${min} and ${max}`);
      return n;
    };
    const runs = num(args.runs, DEFAULTS.runs, '--runs', { min: 1, max: 20, int: true });
    const maxSteps = num(args.maxSteps, DEFAULTS.maxSteps, '--max-steps', { min: 1, max: 100, int: true });
    const budgetUsd = num(args.budgetUsd, DEFAULTS.budgetUsd, '--budget-usd', { min: 0.01, max: 50 });
    const modelId = args.model || DEFAULTS.modelId;
    if (!PRICES[modelId]) console.warn(`warning: no price entry for "${modelId}", the spend guard prices it conservatively`);

    let makeModel;
    if (args.dryRun) {
      const scripted = await vite.ssrLoadModule('/src/codeMode/benchmark/scriptedModel.js');
      makeModel = ({ task, mode }) => scripted.createScriptedModel(scripted.scriptedPlanFor(task, mode));
      console.log('DRY RUN: scripted offline model, synthetic token counts, no network.');
    } else {
      secret = loadOpenAiKey();
      if (!secret) throw new Error('no OpenAI key: set OPENAI_API_KEY or APIKEY_OPENAI (in the environment or .env)');
      const { createOpenAI } = await import('@ai-sdk/openai');
      const provider = createOpenAI({ apiKey: secret });
      makeModel = () => provider(modelId);
      console.log(`LIVE RUN: model ${modelId}, runs ${runs}, max steps ${maxSteps}, budget ${budgetUsd} USD (estimated)`);
    }

    const report = await runBenchmark({
      tasks, modes, runs, modelId, maxSteps, budgetUsd, makeModel, secret,
      log: (line) => console.log(redact(line, secret)),
    });
    report.meta.dryRun = args.dryRun;

    console.log('\n' + redact(reportMod.formatTable(report), secret));
    const dir = path.join(root, 'benchmark-results');
    mkdirSync(dir, { recursive: true });
    const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    writeFileSync(file, redact(reportMod.toJson(report), secret));
    console.log(`\nresults written to ${path.relative(root, file)}`);
    if (report.meta.aborted) exitCode = 2;
  } catch (e) {
    let harnessRedact = (s) => s;
    try {
      harnessRedact = (await vite.ssrLoadModule('/src/codeMode/benchmark/harness.js')).redact;
    } catch {
      // keep identity
    }
    console.error('benchmark failed:', harnessRedact(e?.message || String(e), secret));
    exitCode = 1;
  } finally {
    await vite.close();
  }
  process.exit(exitCode);
}

main();
