const path = require('path')

/** Jest com preset do Expo. O domínio compartilhado (../src/domain) é transformado e testado junto. */
module.exports = {
  preset: 'jest-expo',
  resolver: 'react-native-reanimated/jest/resolver',
  rootDir: __dirname,
  roots: ['<rootDir>/tests', '<rootDir>/src'],
  setupFiles: ['<rootDir>/src/polyfills.ts'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
    '^@shared/(.*)$': '<rootDir>/../src/$1',
  },
  // Dependências do código compartilhado são resolvidas a partir de mobile/node_modules.
  moduleDirectories: ['node_modules', path.join(__dirname, 'node_modules')],
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|react-native-svg|lucide-react-native|zustand|@react-three/.*|three)',
  ],
  testPathIgnorePatterns: ['/node_modules/', '/dist-check/'],
  collectCoverageFrom: ['src/**/*.{ts,tsx}', '!src/app/**', '!**/*.d.ts'],
}
