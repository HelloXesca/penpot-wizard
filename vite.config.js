import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import livePreview from "vite-live-preview";
import { nodePolyfills } from 'vite-plugin-node-polyfills';
import { fileURLToPath, URL } from 'node:url';

// PYA VULN-009: Penpot fetches manifest.json and plugin.js cross-origin, so the dev and preview
// servers need CORS, but only for Penpot. Allowing every origin let any website the developer
// visits read the served files. Add a self-hosted Penpot with
// PENPOT_ORIGINS="https://penpot.example.com,http://localhost:3449".
const PENPOT_ORIGINS = [
  'https://design.penpot.app',
  'https://early.penpot.dev',
  'http://localhost:9001',
  ...(process.env.PENPOT_ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean),
]
const cors = { origin: PENPOT_ORIGINS }

// PYA VULN-012: API keys live in the UI's localStorage. The CSP of production builds limits where
// the UI may send data, so injected script cannot post keys or designs to another server. Scripts
// and styles are not restricted here (Penpot's iframe and React's inline styles need them).
// Keep the list in step with every fetch in src/ (providers, icon downloads, same-origin assets).
export const CONNECT_SRC = [
  "'self'",
  'https://api.openai.com',
  'https://openrouter.ai',
  'https://raw.githubusercontent.com',
  // RAG tools: @orama/plugin-embeddings loads the Universal Sentence Encoder from tfhub.dev,
  // which redirects to www.kaggle.com and then to storage.googleapis.com. CSP checks every hop.
  // storage.googleapis.com is broad (any bucket); accepted by the product owner on 2026-12-21.
  'https://tfhub.dev',
  'https://www.kaggle.com',
  'https://storage.googleapis.com',
  'data:',
  'blob:',
]
const CSP = [
  `connect-src ${CONNECT_SRC.join(' ')}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

function contentSecurityPolicy() {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
    ],
  }
}

// https://vite.dev/config/
export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  plugins: [
    react(),
    livePreview({
      reload: true,
    }),
    nodePolyfills({ include: ['stream', 'util'] }),
    contentSecurityPolicy(),
  ],
  define: {
    'import.meta.env.VITE_STANDALONE_MODE': JSON.stringify(process.env.VITE_STANDALONE_MODE || 'false'),
  },
  build: {
    emptyOutDir: false,
  },
  server: {
    port: 5174,
    cors,
  },
  preview: {
    port: 5174,
    cors,
  },
})
