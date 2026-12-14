// Monorepo ESLint (flat config): TypeScript everywhere, React hooks + Next.js rules for the web app.
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import nextPlugin from '@next/eslint-plugin-next';

export default tseslint.config(
  { ignores: ['.dev-logs/**', '**/node_modules/**', '**/dist/**', '**/.next/**', '**/.next-*/**', '**/.vercel/**', '**/.turbo/**', '**/android/**', '**/ios/**', '**/.expo/**', '**/coverage/**', '**/next-env.d.ts', 'storage/**', '**/*.config.js', 'packages/database/generated/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      // The codebase validates untyped input with Zod at the boundary; `any` is used deliberately in a few adapters.
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none', ignoreRestSiblings: true }],
      'no-empty': ['error', { allowEmptyCatch: true }],
      // `cond ? a() : b()` and `x && f()` are an intentional, readable style here.
      '@typescript-eslint/no-unused-expressions': ['error', { allowShortCircuit: true, allowTernary: true }],
    },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}', 'apps/mobile/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' },
  },
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    plugins: { '@next/next': nextPlugin },
    rules: {
      ...nextPlugin.configs.recommended.rules, ...nextPlugin.configs['core-web-vitals'].rules,
      // Images here are served by the authenticated API, data: URLs or user uploads; next/image cannot optimise them.
      '@next/next/no-img-element': 'off',
    },
    settings: { next: { rootDir: 'apps/web' } },
  },
  {
    files: ['**/*.{js,mjs,cjs}'],
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
);
