// SRS-10 FR-8: export-shapes, generate-code and (blocked) export-file. These run in the UI and are
// not scriptable (FR-13.1): the bytes and the full code stay in the browser (exportFilesStore) and
// the model gets only names, sizes and capped code (NFR-5). The chat shows file cards and code
// blocks under the tool row (ToolCallDetails).
import { z } from 'zod';
import { ClientQueryType as T } from '@/types/types';
import { sendMessageToPlugin } from '@/utils/pluginUtils';
import { addExportFiles, addGeneratedCode } from '@/stores/exportFilesStore';

export const EXPORT_TIMEOUT_MS = 120000; // FR-1.5
export const CODE_TIMEOUT_MS = 60000;
export const MODEL_CODE_LIMIT = 32 * 1024; // FR-8.3, Q-4

const READY_HINT = 'The user can download them from the cards in the chat.';

const failure = (message) => ({ success: false, message, payload: { error: message } });

const errorMessage = (err) => (err instanceof Error ? err.message : String(err));

let localCallSeq = 0;
const callIdOf = (options) => options?.toolCallId || `export-${Date.now()}-${(localCallSeq += 1)}`;

/** Removes the bytes from a plugin file list: the model sees names and sizes only (NFR-5). */
const describeFiles = (files) => files.map(({ name, size, type, scale, defaulted }) => ({
  name, size, type, ...(scale ? { scale } : {}), ...(defaulted ? { defaulted } : {}),
}));

async function runFileExport(type, input, options, label) {
  let response;
  try {
    response = await sendMessageToPlugin(type, { ...input, keepNotice: true }, { timeoutMs: EXPORT_TIMEOUT_MS });
  } catch (err) {
    return failure(`${label} failed: ${errorMessage(err)}`);
  }
  if (!response?.success) {
    const { files, ...rest } = response?.payload ?? {};
    return {
      success: false,
      message: response?.message || `${label} failed.`,
      payload: { ...rest, ...(Array.isArray(files) ? { files: describeFiles(files) } : {}) },
    };
  }
  const files = Array.isArray(response.payload?.files) ? response.payload.files : [];
  addExportFiles(callIdOf(options), files);
  const listed = files.map((f) => f.name).join(', ');
  const skipped = response.payload?.skipped ?? [];
  return {
    success: true,
    message: `${files.length} file(s) ready to download: ${listed}. ${READY_HINT}${skipped.length ? ` ${skipped.length} skipped (over 25 MB per call).` : ''}`,
    payload: {
      files: describeFiles(files),
      totalBytes: response.payload?.totalBytes ?? files.reduce((n, f) => n + (f.size ?? 0), 0),
      ...(skipped.length ? { skipped } : {}),
    },
  };
}

/** FR-8.3: each part capped for the model, marked when cut. */
export function capForModel(text, limit = MODEL_CODE_LIMIT) {
  const s = String(text ?? '');
  return s.length > limit
    ? { text: s.slice(0, limit), truncated: true, length: s.length }
    : { text: s, truncated: false, length: s.length };
}

export async function generateCode(input, options) {
  let response;
  try {
    response = await sendMessageToPlugin(T.GENERATE_CODE, { ...input, keepNotice: true }, { timeoutMs: CODE_TIMEOUT_MS });
  } catch (err) {
    return failure(`generate-code failed: ${errorMessage(err)}`);
  }
  if (!response?.success) return response ?? failure('generate-code failed.');
  const { shapes = [], markupType, markup, css, fontFaces } = response.payload ?? {};
  addGeneratedCode(callIdOf(options), {
    markupType,
    markup,
    css,
    ...(typeof fontFaces === 'string' ? { fontFaces } : {}),
    baseName: shapes[0]?.name || 'code',
  });
  const parts = {
    markup: capForModel(markup),
    css: capForModel(css),
    ...(typeof fontFaces === 'string' ? { fontFaces: capForModel(fontFaces) } : {}),
  };
  const cut = Object.entries(parts).filter(([, p]) => p.truncated).map(([k]) => k);
  return {
    success: true,
    message: `Generated ${String(markupType).toUpperCase()} and CSS for ${shapes.length} shape(s).${cut.length ? ` Cut at 32 KB for you: ${cut.join(', ')}; the user has the full code in the chat.` : ''} The user can copy or download it from the chat.`,
    payload: { shapes, markupType, ...parts },
  };
}

/** What the chat stores (SRS-8 FR-7.3): sizes only, so localStorage stays small. */
export function codeToStoredOutput(output) {
  if (!output?.success || !output.payload) return output;
  const strip = (p) => (p ? { length: p.length, truncated: p.truncated } : undefined);
  const { markup, css, fontFaces, ...rest } = output.payload;
  return {
    ...output,
    payload: { ...rest, markup: strip(markup), css: strip(css), ...(fontFaces ? { fontFaces: strip(fontFaces) } : {}) },
  };
}

const shapeIds = (max) => z.array(z.string().min(1)).min(1).max(max).describe('Ids of the shapes or boards.');

export const toolsExport = [
  {
    id: 'export-shapes',
    name: 'ExportShapesTool',
    description: `Exports shapes or boards as files the user can download from the chat (PNG, JPEG, WEBP, SVG or PDF).
      Without format, each shape's export presets are used (PNG 1x if it has none). You get only file names and
      sizes, never the content. Each file takes about 2.5 s (PDF about 4.5 s). Up to 20 shapes and 25 MB per call.`,
    inputSchema: z.object({
      shapeIds: shapeIds(20),
      format: z.enum(['png', 'jpeg', 'webp', 'svg', 'pdf']).optional(),
      scale: z.number().min(0.5).max(4).optional().describe('1 = 100%. Default 1.'),
      skipChildren: z.boolean().optional().describe('Export the shape without its children.'),
      suffix: z.string().max(40).optional().describe('Added to each file name, for example "@2x".'),
    }),
    function: (input, options) => runFileExport(T.EXPORT_SHAPES, input, options, 'export-shapes'),
  },
  {
    id: 'generate-code',
    name: 'GenerateCodeTool',
    description: `Generates Penpot's HTML (or SVG) and CSS for shapes or boards, plus @font-face rules. You get each
      part up to 32 KB (marked truncated when cut); the user gets the full code in the chat with Copy and Download.
      Use it when the user asks for code. Up to 10 shapes.`,
    inputSchema: z.object({
      shapeIds: shapeIds(10),
      markup: z.enum(['html', 'svg']).optional().default('html'),
      css: z.object({
        withPrelude: z.boolean().optional().default(true).describe('Include the base CSS reset.'),
        includeChildren: z.boolean().optional().default(true),
      }).optional().default({ withPrelude: true, includeChildren: true }),
      fontFaces: z.boolean().optional().default(true).describe('Include @font-face rules.'),
    }),
    function: generateCode,
    toStoredOutput: codeToStoredOutput,
  },
];

/**
 * FR-8.2: blocked. On Penpot 2.20.1 currentFile.export fails ("No matching clause", Spike S-5), so
 * this tool is not given to agents until S-7 passes.
 */
export const blockedExportTools = [
  {
    id: 'export-file',
    name: 'ExportFileTool',
    description: `Exports the whole Penpot file for the user to download: format penpot or zip. libraries says what to do
      with connected libraries: include (default), merge, detach or link-later. You get only the file name and size.`,
    inputSchema: z.object({
      format: z.enum(['penpot', 'zip']).optional().default('penpot'),
      libraries: z.enum(['include', 'merge', 'detach', 'link-later']).optional().default('include'),
    }),
    function: (input, options) => runFileExport(T.EXPORT_FILE, input, options, 'export-file'),
  },
];
