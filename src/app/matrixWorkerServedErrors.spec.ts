import { type MatrixCredentials } from '@/adapters/matrix/matrixLogin'
import { type DiagnosticContext } from '@/application/ports/Diagnostics'

import { connectRpc } from './rpc'

// Issue #738: what the worker met must reach the error reporting of the
// page. A method a tab calls on the worker that throws is one of those
// failures: the tab that called gets the rejection, and the page reports it
// too (through `tab.report`), even when the caller catches it and says nothing.
//
// The worker and the tab talk over a real message channel through the real
// rpc; the Matrix client, the Web Locks and the watch of the store are doubles.

const A = {
  homeserverUrl: 'https://hs.test',
  userId: '@a:hs.test',
  deviceId: 'Da',
  accessToken: 'ta'
} satisfies MatrixCredentials

jest.mock('./matrixSession', () => ({
  openDeviceSearchIndex: () => Promise.resolve({}),
  startMatrixServices: () =>
    Promise.resolve({
      messageSender: {
        send: () => Promise.reject(new TypeError('cannot send')),
        ping: () => Promise.resolve('pong')
      },
      calls: {},
      session: {
        stop: () => undefined,
        subscribeEnd: () => () => undefined,
        subscribeSyncStopped: () => () => undefined
      }
    })
}))
jest.mock('./storeLock', () => ({
  holdStoreLock: () => Promise.resolve({ release: () => undefined })
}))
jest.mock('./keysStoreWatch', () => ({
  watchKeysStore: () => () => undefined
}))
jest.mock('@/adapters/matrix/quietLogger', () => ({
  setSdkErrorSink: () => undefined,
  setSdkWarnSink: () => undefined
}))

interface WorkerSide {
  control: { start(c: MatrixCredentials, o: object): Promise<unknown> }
  messageSender: { send(): Promise<void>; ping(): Promise<string> }
}

async function connectedTab(): Promise<{
  worker: WorkerSide
  reports: [Error, DiagnosticContext][]
  close: () => void
}> {
  jest.resetModules()
  const listeners = new Map<string, ((event: unknown) => void)[]>()
  Object.assign(globalThis, {
    self: globalThis,
    addEventListener: (type: string, each: (event: unknown) => void) => {
      listeners.set(type, [...(listeners.get(type) ?? []), each])
    }
  })
  await import('./matrixWorker')
  const channel = new MessageChannel()
  channel.port1.start()
  channel.port2.start()
  const reports: [Error, DiagnosticContext][] = []
  const tab = {
    report: (error: Error, context: DiagnosticContext) => {
      reports.push([error, context])
      return Promise.resolve()
    },
    readStoreKey: () => Promise.resolve(null),
    createStoreKey: () => Promise.resolve(null),
    openSsoFallback: () => Promise.resolve()
  }
  const rpc = connectRpc<{
    control: WorkerSide['control']
    'messageSender @a:hs.test': WorkerSide['messageSender']
  }>(channel.port2, target => (target === 'tab' ? tab : undefined))
  for (const connect of listeners.get('connect') ?? []) {
    connect({ ports: [channel.port1] })
  }
  return {
    worker: {
      control: rpc.remote('control'),
      messageSender: rpc.remote('messageSender @a:hs.test')
    },
    reports,
    close: () => {
      channel.port1.close()
      channel.port2.close()
    }
  }
}

const settle = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 20))

describe('an error thrown in a method the worker serves', () => {
  it('reaches the report of the page, though the caller swallows it', async () => {
    const { worker, reports, close } = await connectedTab()
    await worker.control.start(A, { liveKitUrl: null })

    await worker.messageSender.send().catch(() => undefined)
    await settle()

    expect(reports.map(([error]) => error.message)).toContain('cannot send')
    close()
  })

  it('still rejects the caller with that error', async () => {
    const { worker, close } = await connectedTab()
    await worker.control.start(A, { liveKitUrl: null })

    await expect(worker.messageSender.send()).rejects.toThrow('cannot send')
    close()
  })

  it('reports nothing for a call that succeeds', async () => {
    const { worker, reports, close } = await connectedTab()
    await worker.control.start(A, { liveKitUrl: null })

    expect(await worker.messageSender.ping()).toBe('pong')
    await settle()

    expect(reports).toEqual([])
    close()
  })
})
