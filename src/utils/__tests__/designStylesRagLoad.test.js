// @vitest-environment node
// SRS-32 FR-2.5: the built database loads through the app's own ragUtils.js.
import { describe, it, expect, afterAll, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { search } from '@orama/orama';
import { initializeOramaDb } from '../ragUtils.js';
import { buildRecords, readSkill, DB_PATH } from '../../../scripts/buildDesignStylesRag.js';

describe('SRS-32 AC-9: the design styles database in the app', () => {
  afterAll(() => vi.unstubAllGlobals());

  it('loads with every record and finds a new style', async () => {
    const zip = readFileSync(DB_PATH);
    vi.stubGlobal('fetch', async () => new Response(zip));
    // 'openai' = precomputed vectors: no embedding model is loaded.
    const db = await initializeOramaDb('designRagToolContents.zip', 'openai');
    expect(db.data.docs.count).toBe(buildRecords(readSkill().styles).length);
    const { hits } = await search(db, { term: 'Neobrutalism palettes' });
    expect(hits.length).toBeGreaterThan(0);
    const fresh = await search(db, { term: 'Synthwave', properties: ['text'] });
    expect(fresh.hits.some((h) => h.document.id.startsWith('synthwave:'))).toBe(true);
  }, 60000);
});
