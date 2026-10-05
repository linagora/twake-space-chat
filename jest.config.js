// Dates are rendered and compared in UTC whatever the machine timezone
process.env.TZ = 'UTC'

// Packages published as ES modules only, transpiled to CommonJS for Jest
const ESM_PACKAGES = [
  'matrix-js-sdk',
  'p-retry',
  'is-network-error',
  'content-type',
  'openid-client',
  'oauth4webapi',
  'jose'
]

/** @type {import('jest').Config} */
export default {
  testEnvironment: 'node',
  resetMocks: true,
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.spec.ts'],
  // Need the Docker stack: `npm run test:integration`
  testPathIgnorePatterns: ['/node_modules/', '\\.integration\\.spec\\.ts$'],
  transform: {
    '^.+\\.[cm]?[jt]s$': ['ts-jest', { tsconfig: 'tsconfig.jest.json' }]
  },
  transformIgnorePatterns: [`/node_modules/(?!(${ESM_PACKAGES.join('|')})/)`],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1'
  }
}
