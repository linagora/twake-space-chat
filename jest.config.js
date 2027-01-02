process.env.TZ = 'UTC'

const ESM_PACKAGES = [
  '@linagora/twake-mui',
  '@linagora/twake-icons',
  '@linagora/twake-app-skeleton',
  '@linagora/twake-sdk',
  '@linagora/twake-bar',
  '@linagora/twake-react-new-version',
  'matrix-js-sdk',
  'react-router',
  '@remix-run/route-pattern',
  'cookie-es',
  'p-retry',
  'is-network-error',
  'content-type',
  'openid-client',
  'oauth4webapi',
  'jose',
  '@linagora/twake-embed'
]

const swc = parser => [
  '@swc/jest',
  {
    jsc: {
      parser,
      target: 'es2022',
      transform: { react: { runtime: 'automatic' } }
    }
  }
]

/** @type {import('jest').Config} */
export default {
  testEnvironment: 'node',
  testTimeout: 20000,
  globals: { __MEDIAPIPE_VERSION__: '0.10.14' },
  resetMocks: true,
  setupFilesAfterEnv: [
    '<rootDir>/src/test/textEncoderGlobal.ts',
    '<rootDir>/src/test/resetStagedFiles.ts',
    '<rootDir>/src/test/asyncUtilTimeout.ts',
    '<rootDir>/src/test/snoozeNotificationPrompt.ts',
    '<rootDir>/src/test/mediaCannotDecode.ts',
    '<rootDir>/src/test/lottieStub.ts'
  ],
  roots: ['<rootDir>/src'],
  testMatch: ['**/*.spec.{ts,tsx}'],
  testPathIgnorePatterns: ['/node_modules/', '\\.integration\\.spec\\.ts$'],
  transform: {
    '^.+\\.[cm]?ts$': swc({ syntax: 'typescript' }),
    '^.+\\.tsx$': swc({ syntax: 'typescript', tsx: true }),
    '^.+\\.[cm]?jsx?$': swc({ syntax: 'ecmascript', jsx: true })
  },
  transformIgnorePatterns: [`/node_modules/(?!(${ESM_PACKAGES.join('|')})/)`],
  moduleNameMapper: {
    '^@linagora/twake-oidc$':
      '<rootDir>/node_modules/@linagora/twake-oidc/dist/index.js',
    '^@linagora/twake-mui$':
      '<rootDir>/node_modules/@linagora/twake-mui/dist/index.js',
    '^(react-markdown|remark-gfm|remark-parse)$':
      '<rootDir>/src/test/esmStub.cjs',
    'routeModules\\.js$': '<rootDir>/src/test/esmStub.cjs',
    '^unified$': '<rootDir>/src/test/unifiedStub.cjs',
    '\\.(png|jpe?g|gif|svg|webp)$': '<rootDir>/src/test/fileStub.cjs',
    '^@/(.*)$': '<rootDir>/src/$1'
  }
}
