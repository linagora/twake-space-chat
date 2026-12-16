import { existsSync, readFileSync } from 'node:fs'

import { defineConfig, type RsbuildPlugin } from '@rsbuild/core'
import { pluginReact } from '@rsbuild/plugin-react'

import { pluginSentrySourceMaps } from '@linagora/twake-feedback/rsbuild'

import { versionFileContent } from './src/app/versionFile'

// ponytail: plain @rsbuild/core until rsbuild-config-twake-app is published
// (twake-react-app section 3), then switch
// The version of package.json, in the app (analytics, settings): one
// release, one number (docs/release.md)
const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as {
  version: string
}
// The wasm of MediaPipe for the blur of the camera (#1115), served from our own
// origin under its version, as Meet does (vite.config.ts): the version of
// @livekit/track-processors must be the one installed
const readVersion = (path: string): string =>
  (JSON.parse(readFileSync(path, 'utf8')) as { version: string }).version
const mediapipeVersion = readVersion(
  'node_modules/@mediapipe/tasks-vision/package.json'
)
const { dependencies: livekitDependencies } = JSON.parse(
  readFileSync('node_modules/@livekit/track-processors/package.json', 'utf8')
) as { dependencies: Record<string, string> }
if (livekitDependencies['@mediapipe/tasks-vision'] !== mediapipeVersion) {
  throw new Error(
    `@mediapipe/tasks-vision@${mediapipeVersion} is installed but @livekit/track-processors needs ${String(livekitDependencies['@mediapipe/tasks-vision'])}: pin it in package.json`
  )
}
// One id per build, in the bundle and in /version.json: a tab that reads
// another one there runs an older build and offers a reload (D594). The
// commit in CI (Dockerfile), the time of the build otherwise
// (an ARG of the Dockerfile left out is an empty string)
const buildFromEnv = process.env.BUILD_ID ?? ''
const buildId = buildFromEnv !== '' ? buildFromEnv : Date.now().toString(36)

// The notes of the release (D744): none while the file is missing or broken
const readNotes = (): unknown => {
  try {
    return JSON.parse(readFileSync('release-notes.json', 'utf8'))
  } catch {
    return undefined
  }
}

const pluginVersionFile: RsbuildPlugin = {
  name: 'twake-version-file',
  setup: api => {
    api.processAssets({ stage: 'additional' }, ({ compilation, sources }) => {
      compilation.emitAsset(
        'version.json',
        new sources.RawSource(
          JSON.stringify(versionFileContent(buildId, readNotes()))
        )
      )
    })
  }
}

export default defineConfig({
  plugins: [
    pluginReact(),
    pluginVersionFile,
    // The release errorReporting.ts gives to Sentry.init
    pluginSentrySourceMaps({ release: `${version}+${buildId}` })
  ],
  html: { template: './public/index.html' },
  server: {
    host: process.env.HOST ?? 'localhost',
    port: Number(process.env.PORT ?? 3000),
    historyApiFallback: true,
    publicDir: { name: 'public' }
  },
  dev: {
    // Compiled on demand, the chunk of the Rust crypto (a dynamic import)
    // was not ready for the first sign-in after a start: « Loading chunk
    // failed ». Everything is compiled at start instead
    lazyCompilation: false,
    setupMiddlewares: [
      middlewares => {
        // The runtime configuration: the homeserver of this run (e2e), or
        // nothing. Always answered, or the HTML fallback would be served as
        // a script
        middlewares.unshift((request, response, next) => {
          if (request.url === '/.env.js' && !existsSync('public/.env.js')) {
            response.setHeader('content-type', 'text/javascript')
            response.end(
              [
                'HOMESERVER_URL',
                'TWAKE_SPACE_URL',
                'PUSH_GATEWAY_URL',
                'TWAKE_DRIVE_URL',
                'TWAKE_MAIL_URL',
                'TWAKE_CALENDAR_URL',
                'TWAKE_TASKS_URL',
                'TWAKE_CALENDAR_API_URL',
                'PUBLIC_PAGES_URL',
                'SSO_URL',
                'SSO_CLIENT_ID',
                'SENTRY_DSN',
                'SENTRY_ENVIRONMENT',
                'SENTRY_FEEDBACK_ENABLED',
                'CALLS_ENABLED',
                'SCRIBE_ENABLED',
                'ASSISTANT_CREATOR_USER_ID',
                'RELEASE_NOTES_ROOM'
              ]
                .filter(name => process.env[name])
                .map(
                  name =>
                    `window.${name} = ${JSON.stringify(process.env[name])}`
                )
                .join('\n')
            )
            return
          }
          next()
        })
      }
    ]
  },
  source: {
    entry: { index: './src/app/main.tsx' },
    define: {
      'process.env.APP_VERSION': JSON.stringify(version),
      'process.env.BUILD_ID': JSON.stringify(buildId),
      __MEDIAPIPE_VERSION__: JSON.stringify(mediapipeVersion)
    }
  },
  resolve: { alias: { '@': './src' } },
  // ponytail: until twake-mui declares `"sideEffects": false` in its
  // package.json, then delete this rule. Its index re-exports every
  // component, and without that field the bundler keeps every module it
  // names, used or not: the bottom sheet (react-spring, use-gesture), the
  // virtualized table (react-virtuoso), the markdown parser, cozy-intent.
  // Its modules only define components and constants (no top-level call
  // into another module, checked on 19.3.0): 642 to 556 kB gzip of
  // initial JavaScript. Risk: a later version that adds a top-level effect
  // would see it dropped silently
  tools: {
    rspack: {
      module: {
        rules: [
          {
            test: /[\\/]node_modules[\\/]@linagora[\\/]twake-mui[\\/]/,
            sideEffects: false
          },
          // `meeting.ts` re-exports `meetingMessageText`, which holds the
          // calculation of series (RRULE): with no flag, the page that reads
          // `meeting.ts` loads it though it never calls it. The files of
          // `domain/` only define functions, no top-level call
          {
            test: /[\\/]src[\\/]domain[\\/]meeting[A-Za-z]*\.ts$/,
            sideEffects: false
          }
        ]
      }
    }
  },
  output: {
    distPath: { root: 'dist' },
    copy: [
      {
        from: 'node_modules/@mediapipe/tasks-vision/wasm',
        // `toType`: a name like « 0.10.14 » reads as a file name otherwise
        to: `assets/mediapipe/wasm/${mediapipeVersion}`,
        toType: 'dir'
      }
    ]
  }
})
