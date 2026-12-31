/** @jest-environment jsdom */
import { WORKER_FILES_META } from '@/domain/workerFilesMeta'

import { fetchWorkerFiles } from './workerFiles'

const asked: string[] = []
let isOnline = true

function servePage(files: string): void {
  document.head.innerHTML = `<meta name="${WORKER_FILES_META}" content="${files}">`
}

describe('the files of the Matrix worker', () => {
  beforeEach(() => {
    asked.length = 0
    isOnline = true
    localStorage.clear()
    globalThis.fetch = ((url: string) => {
      asked.push(url)
      return isOnline
        ? Promise.resolve({
            ok: true,
            arrayBuffer: () => Promise.resolve(new ArrayBuffer(0))
          })
        : Promise.reject(new Error('offline'))
    }) as typeof fetch
    Object.assign(globalThis, { SharedWorker: jest.fn() })
  })
  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'SharedWorker')
  })

  it('are asked for together, the wasm without waiting for the scripts', () => {
    servePage('/static/js/sdk.js /static/js/crypto.js /static/wasm/c.wasm')

    void fetchWorkerFiles()

    expect(asked).toEqual([
      '/static/js/sdk.js',
      '/static/js/crypto.js',
      '/static/wasm/c.wasm'
    ])
  })

  it('are asked for once per build', async () => {
    servePage('/static/js/a1.js /static/wasm/c.wasm')
    await fetchWorkerFiles()
    asked.length = 0

    await fetchWorkerFiles()
    expect(asked).toEqual([])

    servePage('/static/js/b2.js /static/wasm/c.wasm')
    await fetchWorkerFiles()
    expect(asked).toEqual(['/static/js/b2.js', '/static/wasm/c.wasm'])
  })

  it('are asked for again after a download that failed', async () => {
    servePage('/static/wasm/c.wasm')
    isOnline = false
    await fetchWorkerFiles()
    isOnline = true

    await fetchWorkerFiles()

    expect(asked).toEqual(['/static/wasm/c.wasm', '/static/wasm/c.wasm'])
  })

  it('are the wasm alone where the page runs the client itself', () => {
    Reflect.deleteProperty(globalThis, 'SharedWorker')
    servePage('/static/js/sdk.js /static/wasm/c.wasm')

    void fetchWorkerFiles()

    expect(asked).toEqual(['/static/wasm/c.wasm'])
  })

  it('are left to the worker by a page that lists none', async () => {
    document.head.innerHTML = ''

    await fetchWorkerFiles()

    expect(asked).toEqual([])
  })
})
