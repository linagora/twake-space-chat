import base from './jest.config.js'

// Runs against the stack of e2e/docker (`e2e/scripts/start.sh`)
export default {
  ...base,
  testMatch: ['**/*.integration.spec.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
  testTimeout: 60_000,
  // One Synapse for all the files: they run one after the other
  maxWorkers: 1
}
