import js from '@eslint/js'
import globals from 'globals'
import react from 'eslint-plugin-react'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'dist-e2e', 'node_modules', '.gluecharm/docs/plans/spike-results/**']),
  {
    files: ['**/*.{js,jsx}'],
    extends: [
      js.configs.recommended,
      react.configs.flat.recommended,
      react.configs.flat['jsx-runtime'],
      reactHooks.configs.flat['recommended-latest'],
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: {
        ...globals.browser,
        penpot: 'readonly', // Penpot plugin API global
      },
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module',
      },
    },
    settings: {
      react: {
        version: 'detect',
      },
    },
    rules: {
      'no-console': 'warn',
      'react/prop-types': 'off',
      'react/react-in-jsx-scope': 'off',
      'react/jsx-no-comment-textnodes': 'off',
      'react/no-unescaped-entities': 'off',
      'react-hooks/set-state-in-effect': 'off',
      'no-unused-vars': ['error', { 
        "ignoreRestSiblings": true,
        "argsIgnorePattern": "^_",
        "varsIgnorePattern": "^_"
      }],
    },
  },
  {
    files: ['**/*.{js,jsx}'],
    rules: {
      'no-eval': 'error',
      'no-new-func': 'error',
    },
  },
  {
    // The only place allowed to evaluate code (SRS-3 WP-1.6).
    files: ['src/plugin/script/evaluator.js'],
    rules: {
      'no-eval': 'off',
      'no-new-func': 'off',
    },
  },
  {
    files: ['src/plugin/**/*.js'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'ImportExpression',
          message: 'Dynamic import expressions are rejected by the SES compartment Penpot runs plugin.js in.',
        },
      ],
    },
  },
  {
    files: [
      '**/*.config.{js,jsx}',
      '**/*.test.{js,jsx}',
      '**/__tests__/**/*.{js,jsx}',
      'scripts/**/*.js',
      'vite.config.*',
      'vite.config.plugin.js',
    ],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
])
