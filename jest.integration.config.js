import base from './jest.config.js'

// Runs against the stack of e2e/docker (`e2e/scripts/start.sh`)
export default {
  ...base,
  testMatch: ['**/*.integration.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
  testTimeout: 60_000
}
