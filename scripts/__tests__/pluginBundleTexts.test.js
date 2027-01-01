// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { findForbiddenTokens } from '../checkPluginBundle.js';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');

describe('plugin size: the built plugin.js', () => {
  it('plugin size: is under 400 KB, has the tools and not their texts, and passes the SES check', async () => {
    const out = await mkdtemp(join(tmpdir(), 'plugin-texts-'));
    const saved = { dir: process.env.PLUGIN_OUT_DIR, env: process.env.NODE_ENV };
    process.env.PLUGIN_OUT_DIR = out;
    process.env.NODE_ENV = 'production';
    try {
      await build({ root, configFile: join(root, 'vite.config.plugin.js'), logLevel: 'silent', publicDir: false });
      const file = join(out, 'plugin.js');
      const code = await readFile(file, 'utf8');
      expect((await stat(file)).size).toBeLessThan(400 * 1024);
      expect(code).toContain('"place-component"');
      expect(code).not.toContain('Places a copy of a component');
      expect(code).not.toContain('Shape id to clone');
      // the names the model knows the tools by, such as "PlaceComponentTool"
      expect(code.match(/name:["'`]\w+Tool["'`]/g)).toBeNull();
      expect(findForbiddenTokens(code)).toEqual([]);
    } finally {
      process.env.NODE_ENV = saved.env;
      if (saved.dir === undefined) delete process.env.PLUGIN_OUT_DIR;
      else process.env.PLUGIN_OUT_DIR = saved.dir;
      await rm(out, { recursive: true, force: true });
    }
  }, 120000);
});
