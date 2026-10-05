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
        // The runtime configuration of a run (e2e): the homeserver to use
        middlewares.unshift((request, response, next) => {
          const homeserver = process.env.HOMESERVER_URL
          if (request.url === '/.env.js' && homeserver) {
            response.setHeader('content-type', 'text/javascript')
            response.end(
              `window.HOMESERVER_URL = ${JSON.stringify(homeserver)}`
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
