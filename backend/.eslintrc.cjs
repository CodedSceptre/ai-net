/**
 * Backend ESLint configuration.
 *
 * The repository has no bundler; `src/` is compiled with `tsc` (strict mode)
 * so this config focuses lint on genuine hazards rather than style, which is
 * owned by Prettier at the repository root (`npm run format:check`).
 *
 * `npm run lint` (CI backend job) runs: `eslint src --ext .ts`.
 */

module.exports = {
  root: true,
  parser: '@typescript-eslint/parser',
  plugins: ['@typescript-eslint'],
  env: {
    node: true,
    es2021: true,
    jest: true,
  },
  extends: [
    'eslint:recommended',
    'plugin:@typescript-eslint/recommended',
  ],
  ignorePatterns: ['dist/', 'coverage/', 'node_modules/', '*.cjs'],
  rules: {
    // `require()` is used deliberately for the optional smart-contracts SDK
    // bridge (see src/api/app.ts tryLoadStellarRelease).
    '@typescript-eslint/no-require-imports': 'off',
    // Gradual adoption: `any` appears in test doubles and interop shims.
    '@typescript-eslint/no-explicit-any': 'off',
    // Keep signal strength high without failing on intentional pre-existing
    // signatures.
    '@typescript-eslint/no-unused-vars': [
      'warn',
      { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
    ],
    'no-unused-vars': 'off',
  },
};
