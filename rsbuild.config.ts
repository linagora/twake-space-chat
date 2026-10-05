import { existsSync } from 'node:fs'

import { defineConfig } from '@rsbuild/core'
import { pluginReact } from '@rsbuild/plugin-react'

// ponytail: plain @rsbuild/core until rsbuild-config-twake-app is published
// (twake-react-app section 3), then switch
export default defineConfig({
  plugins: [pluginReact()],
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
              ['HOMESERVER_URL', 'TWAKE_SPACE_URL']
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
  source: { entry: { index: './src/app/main.tsx' } },
  resolve: { alias: { '@': './src' } },
  output: { distPath: { root: 'dist' } }
})
