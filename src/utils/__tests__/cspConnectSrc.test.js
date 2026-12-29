// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { CONNECT_SRC } from '../../../vite.config.js';

// The RAG tools (design styles, Penpot user guide) load the Universal Sentence Encoder through
// @orama/plugin-embeddings. tfhub.dev redirects to www.kaggle.com, then storage.googleapis.com,
// and CSP connect-src is checked on every hop. Missing any of them gives "Failed to fetch".
describe('CSP connect-src', () => {
  it('allows every hop of the embeddings model download', () => {
    for (const origin of ['https://tfhub.dev', 'https://www.kaggle.com', 'https://storage.googleapis.com']) {
      expect(CONNECT_SRC).toContain(origin);
    }
  });

  it('keeps same-origin for the RAG database files', () => {
    expect(CONNECT_SRC).toContain("'self'");
  });
});
