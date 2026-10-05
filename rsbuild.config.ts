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
    setupMiddlewares: [
      middlewares => {
        // The runtime configuration: the homeserver of this run (e2e), or
        // nothing. Always answered, or the HTML fallback would be served as
        // a script
        middlewares.unshift((request, response, next) => {
          if (request.url === '/.env.js' && !existsSync('public/.env.js')) {
            const homeserver = process.env.HOMESERVER_URL
            response.setHeader('content-type', 'text/javascript')
            response.end(
              homeserver
                ? `window.HOMESERVER_URL = ${JSON.stringify(homeserver)}`
                : ''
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
