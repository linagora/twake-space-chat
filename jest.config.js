// Dates are rendered and compared in UTC whatever the machine timezone
process.env.TZ = 'UTC'

// Packages published as ES modules only, transpiled to CommonJS for Jest
const ESM_PACKAGES = [
  '@linagora/twake-mui',
  '@linagora/twake-icons',
  '@linagora/twake-sdk',
  'matrix-js-sdk',
  'p-retry',
  'is-network-error',
  'content-type',
  // openid-client (the popup sign-in of the Twake SSO, D39) and its deps
  'openid-client',
  'oauth4webapi',
  'jose',
  // The contract with Twake Space (D43)
  '@linagora/twake-embed'
]

/** @type {import('jest').Config} */
export default {
  testEnvironment: 'node',
  resetMocks: true,
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.spec.{ts,tsx}'],
  // Need the Docker stack: `npm run test:integration`
  testPathIgnorePatterns: ['/node_modules/', '\\.integration\\.spec\\.ts$'],
  transform: {
    '^.+\\.[cm]?[jt]sx?$': ['ts-jest', { tsconfig: 'tsconfig.jest.json' }]
  },
  transformIgnorePatterns: [`/node_modules/(?!(${ESM_PACKAGES.join('|')})/)`],
  moduleNameMapper: {
    // Only an `import` condition: point Jest at its entry file
    '^@linagora/twake-oidc$':
      '<rootDir>/node_modules/@linagora/twake-oidc/dist/index.js',
    '^@linagora/twake-embed$':
      '<rootDir>/node_modules/@linagora/twake-embed/dist/index.js',
    '^@linagora/twake-mui$':
      '<rootDir>/node_modules/@linagora/twake-mui/dist/index.js',
    '^@/(.*)$': '<rootDir>/src/$1'
  }
}
