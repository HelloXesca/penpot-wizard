// SRS-10 FR-8: export to files and code generation. Read-only for the file, so no undo block.
// The bytes and the code go back to the UI only; the UI-side tools (toolsExport.js) keep them in
// the browser and give the model names and sizes (NFR-5). Plugin realm (SES): Date.now() only.
import { API10_QUERY_TYPES as Q } from './queryTypes';
import { errorText, fail, findShapeAnywhere, ok, pp } from './common';

export const MAX_EXPORT_SHAPES = 20;
export const MAX_EXPORT_BYTES = 25 * 1024 * 1024;
export const MAX_CODE_SHAPES = 10;

const FORMATS = ['png', 'jpeg', 'webp', 'svg', 'pdf'];
const EXTENSION = { png: 'png', jpeg: 'jpg', webp: 'webp', svg: 'svg', pdf: 'pdf' };
export const MEDIA_TYPE = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  pdf: 'application/pdf',
  penpot: 'application/octet-stream',
  zip: 'application/zip',
};

/** File names: no path separators or control characters; never empty. */
export function safeFileName(name) {
  const cleaned = Array.from(String(name ?? ''), (ch) => (ch.charCodeAt(0) < 32 ? '-' : ch))
    .join('')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'export';
}

const permissionHint = (err) =>
  /permission/i.test(errorText(err))
    ? ' Reopen the plugin and allow the new permissions when Penpot asks.'
    : '';

/** The export configurations for one shape: the given format, or its presets, or PNG 1x. */
function configsFor(shape, { format, scale, skipChildren, suffix }) {
  if (format) return [{ type: format, scale: scale ?? 1, suffix: suffix ?? '', skipChildren: !!skipChildren }];
  const presets = Array.from(shape.exports ?? []).filter((e) => FORMATS.includes(e?.type));
  if (presets.length) {
    return presets.map((e) => ({
      type: e.type,
      scale: e.scale ?? 1,
      suffix: suffix ?? e.suffix ?? '',
      skipChildren: skipChildren ?? !!e.skipChildren,
    }));
  }
  return [{ type: 'png', scale: scale ?? 1, suffix: suffix ?? '', skipChildren: !!skipChildren, defaulted: true }];
}

/** FR-8.1 export-shapes. Shapes are exported one after another (S-5: about 2.5 s each). */
export async function handleExportShapes(payload) {
  const { shapeIds = [], format, scale, skipChildren, suffix } = payload ?? {};
  if (!Array.isArray(shapeIds) || shapeIds.length === 0) return fail('Give at least one shape id to export.');
  if (shapeIds.length > MAX_EXPORT_SHAPES) return fail(`Export at most ${MAX_EXPORT_SHAPES} shapes per call; ${shapeIds.length} were given.`);
  if (format && !FORMATS.includes(format)) return fail(`Format "${format}" is not supported. Use png, jpeg, webp, svg or pdf.`);
  if (scale !== undefined && !(scale >= 0.5 && scale <= 4)) return fail('Scale must be between 0.5 and 4.');

  const shapes = [];
  const missing = [];
  for (const id of shapeIds) {
    const found = findShapeAnywhere(id);
    if (found) shapes.push(found.shape);
    else missing.push(id);
  }
  if (missing.length) return fail(`Shapes not found: ${missing.join(', ')}. Nothing was exported.`, { missing });

  const files = [];
  const skipped = [];
  const usedNames = new Set();
  let total = 0;
  const started = Date.now();
  for (const shape of shapes) {
    for (const cfg of configsFor(shape, { format, scale, skipChildren, suffix })) {
      const { defaulted, ...config } = cfg;
      let bytes;
      try {
        bytes = await shape.export(config);
      } catch (err) {
        const message = `Penpot could not export "${shape.name}" as ${config.type.toUpperCase()}: ${errorText(err)}.${permissionHint(err)}`;
        return fail(message, { files: files.map(({ data: _d, ...f }) => f), failedShapeId: shape.id });
      }
      const size = bytes?.length ?? 0;
      if (total + size > MAX_EXPORT_BYTES) {
        skipped.push({ shapeId: shape.id, name: shape.name, type: config.type, reason: 'over the 25 MB limit per call' });
        continue;
      }
      total += size;
      const suffixPart = config.suffix ? safeFileName(config.suffix) : '';
      let name = `${safeFileName(shape.name)}${suffixPart}.${EXTENSION[config.type]}`;
      for (let n = 2; usedNames.has(name); n += 1) {
        name = name.replace(/(?: \(\d+\))?(\.[a-z]+)$/, ` (${n})$1`);
      }
      usedNames.add(name);
      files.push({
        shapeId: shape.id,
        name,
        type: config.type,
        mediaType: MEDIA_TYPE[config.type],
        scale: config.scale,
        size,
        ...(defaulted ? { defaulted: true } : {}),
        data: bytes,
      });
    }
  }
  if (!files.length) return fail('Nothing was exported: every file was over the 25 MB limit per call.', { skipped });
  return ok(`Exported ${files.length} file(s), ${total} bytes.`, { files, totalBytes: total, ms: Date.now() - started, ...(skipped.length ? { skipped } : {}) });
}

const LIBRARY_MODES = {
  include: 'include-libraries',
  merge: 'merge-libraries',
  detach: 'detach-libraries',
  'link-later': 'link-later',
};

/** FR-8.2 export-file. Blocked on Penpot 2.20.1 (S-5: "No matching clause"), kept for S-7. */
export async function handleExportFile(payload) {
  const { format = 'penpot', libraries = 'include' } = payload ?? {};
  if (!['penpot', 'zip'].includes(format)) return fail(`Format "${format}" is not supported. Use penpot or zip.`);
  const mode = LIBRARY_MODES[libraries];
  if (!mode) return fail(`libraries must be include, merge, detach or link-later; got "${libraries}".`);
  const file = pp()?.currentFile;
  if (!file || typeof file.export !== 'function') return fail('No file is open.');
  let bytes;
  try {
    bytes = await file.export(format, mode);
  } catch (err) {
    return fail(`Penpot could not export the file: ${errorText(err)}.${permissionHint(err)}`);
  }
  const size = bytes?.length ?? 0;
  if (size > MAX_EXPORT_BYTES * 4) return fail(`The exported file is ${size} bytes, too large to pass to the chat.`);
  const name = `${safeFileName(file.name)}.${format}`;
  return ok(`Exported the file as ${name}, ${size} bytes.`, {
    files: [{ name, type: format, mediaType: MEDIA_TYPE[format], size, data: bytes }],
    totalBytes: size,
  });
}

/** FR-8.3 generate-code: Penpot's markup, CSS and @font-face rules, in full (the UI caps them). */
export async function handleGenerateCode(payload) {
  const { shapeIds = [], markup = 'html', css = {}, fontFaces = true } = payload ?? {};
  if (!Array.isArray(shapeIds) || shapeIds.length === 0) return fail('Give at least one shape id.');
  if (shapeIds.length > MAX_CODE_SHAPES) return fail(`Generate code for at most ${MAX_CODE_SHAPES} shapes per call; ${shapeIds.length} were given.`);
  if (!['html', 'svg'].includes(markup)) return fail(`markup must be html or svg; got "${markup}".`);
  const shapes = [];
  const missing = [];
  for (const id of shapeIds) {
    const found = findShapeAnywhere(id);
    if (found) shapes.push(found.shape);
    else missing.push(id);
  }
  if (missing.length) return fail(`Shapes not found: ${missing.join(', ')}.`, { missing });
  const p = pp();
  const withPrelude = css?.withPrelude ?? true;
  const includeChildren = css?.includeChildren ?? true;
  const markupText = String(p.generateMarkup(shapes, { type: markup }) ?? '');
  const cssText = String(p.generateStyle(shapes, { type: 'css', withPrelude, includeChildren }) ?? '');
  const fontFacesText = fontFaces ? String((await p.generateFontFaces(shapes)) ?? '') : null;
  return ok(`Generated ${markup.toUpperCase()} and CSS for ${shapes.length} shape(s).`, {
    shapes: shapes.map((s) => ({ id: s.id, name: s.name })),
    markupType: markup,
    markup: markupText,
    css: cssText,
    ...(fontFacesText !== null ? { fontFaces: fontFacesText } : {}),
  });
}

export const exportHandlers = {
  [Q.EXPORT_SHAPES]: { run: handleExportShapes, gate: {} },
  [Q.EXPORT_FILE]: { run: handleExportFile, gate: {} },
  [Q.GENERATE_CODE]: { run: handleGenerateCode, gate: {} },
};
