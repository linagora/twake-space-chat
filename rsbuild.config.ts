import { existsSync, readFileSync } from 'node:fs'

import {
  defineConfig,
  mergeRsbuildConfig,
  type RsbuildPlugin
} from '@rsbuild/core'

import { pluginSentrySourceMaps } from '@linagora/twake-feedback/rsbuild'
import { getTwakeRsbuildConfig } from '@linagora/twake-rsbuild-config'

import { SUPPORTED_LANGUAGES } from './src/app/languages'
import { versionFileContent } from './src/app/versionFile'
import { WORKER_CHUNK, WORKER_FILES_META } from './src/domain/workerFilesMeta'

const starting = Object.fromEntries(
  SUPPORTED_LANGUAGES.map(lang => {
    const { login, inTeams } = JSON.parse(
      readFileSync(`src/locales/${lang}.json`, 'utf8')
    ) as {
      login: { startFailed: string }
      inTeams: { login: { starting: string } }
    }
    return [
      lang,
      { loading: inTeams.login.starting, failed: login.startFailed }
    ]
  })
)

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as {
  version: string
}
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
const isWasm = (file: string): boolean => file.endsWith('.wasm')
const isScript = (file: string): boolean => file.endsWith('.js')
const buildFromEnv = process.env.BUILD_ID ?? ''
const buildId = buildFromEnv !== '' ? buildFromEnv : Date.now().toString(36)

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

const pluginWorkerFiles: RsbuildPlugin = {
  name: 'twake-worker-files',
  setup: api => {
    api.modifyHTMLTags(({ headTags, bodyTags }, { compilation }) => {
      const worker = compilation.namedChunks.get(WORKER_CHUNK)
      if (!worker) throw new Error(`No chunk is named ${WORKER_CHUNK}`)
      const chunks = [
        ...[...worker.groupsIterable].flatMap(group => group.chunks),
        ...worker.getAllReferencedChunks()
      ]
      const files = [
        ...new Set(
          chunks.flatMap(chunk => [
            ...[...chunk.files].filter(isScript),
            ...[...chunk.auxiliaryFiles].filter(isWasm)
          ])
        )
      ]
      if (!files.some(isWasm)) throw new Error('The worker loads no wasm')
      headTags.push({
        tag: 'meta',
        attrs: {
          name: WORKER_FILES_META,
          content: files.map(file => `/${file}`).join(' ')
        }
      })
      return { headTags, bodyTags }
    })
  }
}

export default defineConfig(
  mergeRsbuildConfig(getTwakeRsbuildConfig(), {
    plugins: [
      pluginVersionFile,
      pluginWorkerFiles,
      pluginSentrySourceMaps({ release: `${version}+${buildId}` })
    ],
    html: { template: './public/index.html', templateParameters: { starting } },
    server: {
      host: process.env.HOST ?? 'localhost',
      port: Number(process.env.PORT ?? 3000),
      historyApiFallback: true,
      publicDir: { name: 'public' }
    },
    dev: {
      lazyCompilation: false,
      // oxlint-disable-next-line typescript/no-deprecated -- moving /.env.js to server.setup changes the dev server, a change of its own
      setupMiddlewares: [
        middlewares => {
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
                  'RELEASE_NOTES_ROOM',
                  'TEAMS_TAB_ENABLED',
                  'TEAMS_APP_IDS',
                  'TEAMS_NOTIFICATION_SERVICE_URL'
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
    resolve: {
      alias: {
        '@': './src',
        // The `f` of twake-i18n brings date-fns with seven locales; dates are
        // written with Intl (src/ui/format.ts), so nothing calls it
        'date-fns/format': false,
        'date-fns/formatDistanceToNow': false,
        ...Object.fromEntries(
          ['de', 'en-GB', 'es', 'fr', 'it', 'ru', 'vi'].map(locale => [
            `date-fns/locale/${locale}`,
            false
          ])
        )
      }
    },
    tools: {
      rspack: {
        module: {
          rules: [
            {
              test: /[\\/]node_modules[\\/]@linagora[\\/](twake-mui|twake-react-new-version)[\\/]/,
              sideEffects: false
            },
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
          to: `assets/mediapipe/wasm/${mediapipeVersion}`,
          toType: 'dir'
        }
      ]
    }
  })
)
