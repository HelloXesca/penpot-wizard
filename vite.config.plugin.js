import { defineConfig } from 'vite'
import { resolve } from 'path'
import { findForbiddenTokens } from './scripts/checkPluginBundle.js'
import { stripToolTextsPlugin } from './scripts/stripToolTexts.js'
import { stubJsonSchemaPlugin } from './scripts/stubJsonSchema.js'
import { trimZodPlugin } from './scripts/trimZod.js'
import { relocationBuilt } from './src/utils/relocationSwitch.js'

// Fail fast (also in watch mode) if the bundle has tokens SES rejects.
function sesTokenGuard() {
  return {
    name: 'ses-token-guard',
    generateBundle(_options, bundle) {
      for (const chunk of Object.values(bundle)) {
        if (chunk.type !== 'chunk') continue
        const found = findForbiddenTokens(chunk.code)
        if (found.length) {
          const f = found[0]
          this.error(
            `SES-forbidden token [${f.rule}] in ${chunk.fileName} at ${f.line}:${f.column} (${found.length} total): ...${f.excerpt}...`
          )
        }
      }
    }
  }
}

// SRS-25 §9.4: while relocation is switched off, the move code is not in the users' plugin.js. The switch is the one of
// relocationSwitch.js; the test build turns it on at run time, so it always has the code.
const moveOff = (mode) => (relocationBuilt() || mode === 'e2e' ? [] : [
  { find: /^\.\.?\/(moveHandlers|moveLockPart)$/, replacement: resolve(__dirname, 'src/plugin/moveOff.js') }
])

// Plugin-specific Vite configuration
export default defineConfig(({ mode }) => ({
  resolve: {
    // Order matters: the specific alias must come before the generic `@`.
    alias: [
      ...moveOff(mode),
      { find: '@/utils/pluginUtils', replacement: resolve(__dirname, 'src/plugin/inRealmPluginUtils.js') },
      { find: '@', replacement: resolve(__dirname, 'src') }
    ]
  },
  // The plugin realm only checks arguments; the texts and the JSON schemas are for the model and stay in the panel build.
  plugins: [stripToolTextsPlugin(), stubJsonSchemaPlugin(), trimZodPlugin(), sesTokenGuard()],
  build: {
    lib: {
      entry: resolve(__dirname, 'src/plugin/plugin.js'),
      name: 'PenpotPlugin',
      fileName: 'plugin',
      formats: ['iife']
    },
    rollupOptions: {
      output: {
        dir: process.env.PLUGIN_OUT_DIR || 'dist',
        entryFileNames: 'plugin.js',
        format: 'iife',
        name: 'PenpotPlugin'
      }
    },
    outDir: process.env.PLUGIN_OUT_DIR || 'dist',
    minify: process.env.NODE_ENV === 'production'
  },
  define: {
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'development')
  }
}))

