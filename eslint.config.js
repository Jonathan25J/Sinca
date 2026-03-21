const { configs } = require('@eslint/js');
const sonarjs = require('eslint-plugin-sonarjs');
const globals = require('globals');

module.exports = [
  configs.recommended,
  sonarjs.configs.recommended,

  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
      },
    },

    rules: {
      complexity: ['warn', 10],
      'max-depth': ['warn', 4],
      'max-lines-per-function': ['warn', 80],
      'max-params': ['warn', 4],

      'no-nested-ternary': 'warn',
      'no-unneeded-ternary': 'warn',

      'no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
      'no-console': 'off',

      'no-implicit-coercion': 'warn',
      eqeqeq: ['error', 'always'],

      'sonarjs/no-duplicate-string': ['warn', { threshold: 5 }],

      'sonarjs/cognitive-complexity': ['warn', 15],

      'sonarjs/no-identical-functions': 'warn',
      'sonarjs/no-redundant-boolean': 'warn',
    },
  },

  {
    files: ['tests/**/*.js'],
    languageOptions: {
      globals: {
        ...globals.jest,
      },
    },
    rules: {
      'max-len': 'off',
      'max-lines-per-function': 'off',
    },
  },
];
