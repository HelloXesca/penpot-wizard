// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { parse } from 'acorn';
import { z } from 'zod';
import { stripToolTexts, STRIPPED } from '../stripToolTexts.js';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');
const toAst = (code) => parse(code, { ecmaVersion: 'latest', sourceType: 'module' });
const strip = (code) => stripToolTexts(code, toAst);

const files = ['src/assets/tools', 'src/types'].flatMap((dir) =>
  readdirSync(resolve(root, dir)).filter((f) => f.endsWith('.js')).map((f) => resolve(root, dir, f)));

const isNode = (n) => n !== null && typeof n === 'object';
const isDescribeCall = (n) => n?.type === 'CallExpression' && n.callee.type === 'MemberExpression'
  && n.callee.property.name === 'describe' && n.arguments.length === 1;
const propName = (p) => p?.key?.name ?? p?.key?.value;
const isToolObject = (n) => n?.type === 'ObjectExpression'
  && n.properties.some((p) => p.type === 'Property' && propName(p) === 'inputSchema');

const isToolName = (p) => p?.type === 'Property' && propName(p) === 'name'
  && ['Literal', 'TemplateLiteral'].includes(p.value.type);

/** Walks both trees side by side; lists every difference that is not one of the three allowed cuts. */
function differences(before, after, path, inToolObject = false) {
  // .describe(x) cut from a chain: the object of the call must be what is left
  if (isDescribeCall(before) && !isDescribeCall(after)) return differences(before.callee.object, after, path);
  if (inToolObject && before?.type === 'Property' && propName(before) === 'description'
    && ['Literal', 'TemplateLiteral'].includes(before.value.type) && after?.value?.value === '') {
    return differences(before.key, after.key, `${path}.key`);
  }
  if (Array.isArray(before)) {
    if (inToolObject) before = before.filter((p) => !isToolName(p));
    if (!Array.isArray(after) || before.length !== after.length) return [path];
    return before.flatMap((item, i) => differences(item, after[i], `${path}[${i}]`, inToolObject));
  }
  if (!isNode(before) || !isNode(after) || before instanceof RegExp) {
    return String(before) === String(after) ? [] : [path];
  }
  const skip = new Set(['start', 'end', 'raw', 'range', 'loc']);
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => !skip.has(k));
  const tool = isToolObject(before);
  return keys.flatMap((k) => differences(before[k], after[k], `${path}.${k}`, tool && k === 'properties'));
}

describe('plugin size: stripToolTexts', () => {
  it('plugin size: cuts .describe(), also in the middle of a chain and after parentheses', () => {
    expect(strip("const a = z.string().optional().describe('x');").code).toBe('const a = z.string().optional();');
    expect(strip("const a = z.string().describe('x').default('d').refine((v) => v);").code)
      .toBe("const a = z.string().default('d').refine((v) => v);");
    expect(strip("const a = (z.string())\n  .describe(on ? 'a' : 'b');").code).toBe('const a = (z.string())\n  ;');
  });

  it('plugin size: empties the description of a tool, a template literal too, and only there', () => {
    const tool = "export const t = { id: 'x', description: `Clone ${positionAdvice('clone')}`, inputSchema: s };";
    expect(strip(tool).code).toBe("export const t = { id: 'x', description: \"\", inputSchema: s };");
    expect(strip("const a = { description: 'kept', name: 'n' };")).toBeNull();
    const schema = "const s = z.object({ description: z.string().describe('t') });";
    expect(strip(schema).code).toBe('const s = z.object({ description: z.string() });');
    expect(strip('const a = 1;')).toBeNull();
  });

  it('plugin size: cuts the name of a tool, and only of a tool', () => {
    expect(strip("const t = { id: 'x', name: 'XTool', inputSchema: s };").code).toBe("const t = { id: 'x',  inputSchema: s };");
    expect(strip("const t = { inputSchema: s, name: `YTool` };").code).toBe('const t = { inputSchema: s,  };');
    expect(strip("f({ id, name, inputSchema: s }); const a = { name: 'kept' };")).toBeNull();
  });

  it('plugin size: a stripped chain accepts and refuses the same inputs', () => {
    const source = `return z.object({
      a: z.string().min(2).describe('a').default('dd').refine((v) => v !== 'no', 'no'),
      b: z.number().int().describe('b').min(1).optional().describe('b again'),
      c: z.array(z.object({ d: z.enum(['x', 'y']).describe('d') }).describe('o')).max(2).describe('c').default([]),
      e: z.string().transform((v) => v.length).describe('e').pipe(z.number().max(3)).optional(),
    }).describe('root').superRefine((v, ctx) => { if (v.b === 7) ctx.addIssue({ code: 'custom', message: 'seven' }); });`;
    const stripped = stripToolTexts(source, (code) =>
      parse(code, { ecmaVersion: 'latest', allowReturnOutsideFunction: true }));
    expect(stripped.code).not.toContain('.describe(');
    // eslint-disable-next-line no-new-func -- runs the two sources written above
    const [full, cut] = [source, stripped.code].map((code) => new Function('z', code)(z));
    const inputs = [{}, { a: 'n' }, { a: 'no' }, { a: 'ok', b: 1 }, { b: 0 }, { b: 1.5 }, { b: 7 }, { c: [{ d: 'x' }] },
      { c: [{ d: 'z' }] }, { c: [{ d: 'x' }, { d: 'y' }, { d: 'x' }] }, { e: 'abc' }, { e: 'abcd' }, null, 'text'];
    const outcome = (schema, input) => {
      const r = schema.safeParse(input);
      return r.success ? { data: r.data } : { issues: r.error.issues };
    };
    for (const input of inputs) expect(outcome(cut, input)).toEqual(outcome(full, input));
  });

  it('plugin size: in every tool and type file only names and descriptions are cut', () => {
    let changed = 0;
    for (const file of files) {
      expect(STRIPPED.test(file)).toBe(true);
      const source = readFileSync(file, 'utf8');
      const result = strip(source);
      if (!result) continue;
      changed++;
      const after = toAst(result.code);
      expect(differences(toAst(source), after, file)).toEqual([]);
      expect(JSON.stringify(after)).not.toContain('"name":"describe"');
    }
    expect(changed).toBeGreaterThan(20);
  });
});
