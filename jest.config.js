// Dates are rendered and compared in UTC whatever the machine timezone
process.env.TZ = 'UTC'

// Packages published as ES modules only, transpiled to CommonJS for Jest
const ESM_PACKAGES = [
  '@linagora/twake-mui',
  '@linagora/twake-icons',
  '@linagora/twake-app-skeleton',
  '@linagora/twake-sdk',
  '@linagora/twake-bar',
  '@linagora/twake-react-new-version',
  'matrix-js-sdk',
  // The real router, for the specs that run a navigation (useDateJump.router)
  'react-router',
  '@remix-run/route-pattern',
  'cookie-es',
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
  // Balances the shards of the CI (`--shard`)
  testSequencer: '<rootDir>/jest.sequencer.js',
  // Whole screens are rendered: a test takes 0.2 to 1 s alone but passed the
  // default 5 s when a full parallel run starves the CPU
  testTimeout: 20000,
  // Set by the build (rsbuild.config.ts), read by the blur of the camera
  globals: { __MEDIAPIPE_VERSION__: '0.10.14' },
  resetMocks: true,
  setupFilesAfterEnv: [
    // jsdom has no TextEncoder: openid-client and react-router read it at import
    '<rootDir>/src/test/textEncoderGlobal.ts',
    '<rootDir>/src/test/resetStagedFiles.ts',
    '<rootDir>/src/test/asyncUtilTimeout.ts',
    '<rootDir>/src/test/snoozeNotificationPrompt.ts',
    '<rootDir>/src/test/lottieStub.ts'
  ],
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
    '^@linagora/twake-mui$':
      '<rootDir>/node_modules/@linagora/twake-mui/dist/index.js',
    // The Markdown of twake-mui, which Chat does not use, on the whole
    // unified ecosystem, published as ES modules only
    '^(react-markdown|remark-gfm|remark-parse)$':
      '<rootDir>/src/test/esmStub.cjs',
    // Loads route modules by a dynamic import(): the router of a framework app,
    // which Chat does not use (see useDateJump.router.spec)
    'routeModules\\.js$': '<rootDir>/src/test/esmStub.cjs',
    '^unified$': '<rootDir>/src/test/unifiedStub.cjs',
    // The pictures of the dialogs of twake-mui (InstallFlagshipAppDialog)
    '\\.(png|jpe?g|gif|svg|webp)$': '<rootDir>/src/test/fileStub.cjs',
    '^@/(.*)$': '<rootDir>/src/$1'
  }
}
