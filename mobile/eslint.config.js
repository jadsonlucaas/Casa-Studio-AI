// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'dist-check/*', '.expo/*', 'android/*', 'ios/*', 'coverage/*'],
  },
  {
    rules: {
      'react/display-name': 'off',
    },
  },
  {
    // Arquivos de configuração executados pelo Node.
    files: ['*.config.js', 'scripts/**/*.js'],
    languageOptions: { globals: { __dirname: 'readonly', require: 'readonly', module: 'writable', process: 'readonly' } },
  },
  {
    // Elementos do three.js (mesh, boxGeometry…) usam propriedades que o React DOM não conhece.
    files: ['src/features/viewer3d/**/*.tsx'],
    rules: { 'react/no-unknown-property': 'off' },
  },
])
