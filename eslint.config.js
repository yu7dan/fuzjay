// Fuzjay · ESLint configuration
// The single source of size and complexity limits. Split code instead of raising a limit.
import js from '@eslint/js'
import tseslint from 'typescript-eslint'

const LIMITS = {
  fileLines: 400,
  testFileLines: 600,
  functionLines: 50,
  complexity: 10,
  depth: 3,
  params: 4,
}

const lines = (max) => ({ max, skipBlankLines: true, skipComments: true })

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/dist/**', '**/coverage/**'] },

  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,

  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // Size and complexity
      'max-lines': ['error', lines(LIMITS.fileLines)],
      'max-lines-per-function': ['error', lines(LIMITS.functionLines)],
      complexity: ['error', LIMITS.complexity],
      'max-depth': ['error', LIMITS.depth],
      'max-params': ['error', LIMITS.params],

      // Structural conventions
      'no-restricted-syntax': [
        'error',
        { selector: 'ExportDefaultDeclaration', message: 'Default exports are forbidden; use named exports.' },
      ],

      // Type discipline
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/explicit-module-boundary-types': 'error',
      '@typescript-eslint/switch-exhaustiveness-check': 'error',
    },
  },

  {
    files: ['**/*.test.ts'],
    rules: {
      'max-lines': ['error', lines(LIMITS.testFileLines)],
      'max-lines-per-function': 'off',
    },
  },

  {
    // Config files themselves need default exports and are not type-checked
    files: ['*.config.{js,ts}', 'eslint.config.js', '.dependency-cruiser.cjs', 'scripts/**/*.mjs', 'apps/*/*.config.{js,ts}', 'apps/*/scripts/**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: {
      ...tseslint.configs.disableTypeChecked.languageOptions,
      // These files run in Node: CommonJS `module` plus the global console/process
      globals: {
        console: 'readonly',
        module: 'readonly',
        process: 'readonly',
        Buffer: 'readonly',
        setTimeout: 'readonly',
      },
    },
    rules: {
      ...tseslint.configs.disableTypeChecked.rules,
      'no-restricted-syntax': 'off',
      '@typescript-eslint/explicit-module-boundary-types': 'off',
    },
  },
)
