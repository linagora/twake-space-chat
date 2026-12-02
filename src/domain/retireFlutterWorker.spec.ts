import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'

import '../../public/web/flutter_service_worker.js'

interface Worker {
  caches: {
    keys: () => Promise<string[]>
    delete: (name: string) => Promise<boolean>
  }
  registration: { unregister: () => Promise<boolean> }
  clients: {
    matchAll: () => Promise<
      { url: string; navigate: (url: string) => Promise<unknown> }[]
    >
  }
}
const { retireFlutterWorker } = globalThis as typeof globalThis & {
  retireFlutterWorker: (worker: Worker) => Promise<void>
}

describe('the worker left by the Flutter client under /web/', () => {
  it('empties the caches of Flutter alone, unregisters and reloads its pages', async () => {
    const deleted: string[] = []
    const reloaded: string[] = []
    const unregister = jest.fn(() => Promise.resolve(true))
    const page = 'https://chat.test/web/'

    await retireFlutterWorker({
      caches: {
        keys: () =>
          Promise.resolve(['flutter-app-cache', 'flutter-temp-cache', 'media']),
        delete: name => {
          deleted.push(name)
          return Promise.resolve(true)
        }
      },
      registration: { unregister },
      clients: {
        matchAll: () =>
          Promise.resolve([
            {
              url: page,
              navigate: url => {
                reloaded.push(url)
                return Promise.resolve(null)
              }
            }
          ])
      }
    })

    expect(deleted).toEqual(['flutter-app-cache', 'flutter-temp-cache'])
    expect(unregister).toHaveBeenCalled()
    expect(reloaded).toEqual([page])
  })
})

// On twake.app the Flutter client registers /web/push_sw.js, not
// flutter_service_worker.js: that address retires itself the same way
describe('the push worker left by the Flutter client under /web/', () => {
  it('loads the worker that retires', () => {
    const imported: string[] = []
    runInNewContext(
      readFileSync(join(__dirname, '../../public/web/push_sw.js'), 'utf8'),
      { self: { importScripts: (url: string) => imported.push(url) } }
    )

    expect(imported).toEqual(['/web/flutter_service_worker.js'])
  })
})
