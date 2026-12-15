import { ConnectionError, MatrixError } from 'matrix-js-sdk'

import {
  quietLogger,
  setSdkErrorSink,
  setSdkWarnSink
} from '@/adapters/matrix/quietLogger'
import { InMemoryDiagnostics } from '@/adapters/memory/InMemoryDiagnostics'

import { createWorkerDiagnostics, wireSdkSinks } from './workerDiagnostics'

const context = { area: 'worker', operation: 'error' }

describe('createWorkerDiagnostics', () => {
  it('reports to the attached tab as a plain error', () => {
    const diagnostics = createWorkerDiagnostics()
    const tab = new InMemoryDiagnostics()
    diagnostics.attach(tab)
    diagnostics.report(new TypeError('boom'), context)
    expect(tab.reports).toHaveLength(1)
    const sent = tab.reports[0]?.error as Error
    expect(sent.name).toBe('TypeError')
    expect(sent.message).toBe('boom')
    expect(tab.reports[0]?.context).toEqual(context)
  })

  it('does not forward what is not an error', () => {
    const diagnostics = createWorkerDiagnostics()
    const tab = new InMemoryDiagnostics()
    diagnostics.attach(tab)
    diagnostics.report({ secret: 'text' }, context)
    expect((tab.reports[0]?.error as Error).message).toBe('non-error thrown')
  })

  it('keeps the newest 100 until a tab attaches, then flushes them', () => {
    const diagnostics = createWorkerDiagnostics()
    for (let each = 0; each < 105; each++) {
      diagnostics.report(new Error(`e${String(each)}`), context)
    }
    const tab = new InMemoryDiagnostics()
    diagnostics.attach(tab)
    expect(tab.reports).toHaveLength(100)
    expect((tab.reports[0]?.error as Error).message).toBe('e5')
  })

  it('stops reporting to a tab that detached', () => {
    const diagnostics = createWorkerDiagnostics()
    const tab = new InMemoryDiagnostics()
    const detach = diagnostics.attach(tab)
    detach()
    diagnostics.report(new Error('late'), context)
    expect(tab.reports).toHaveLength(0)
  })
  it('hands the cause of a failure to the tab with the report', () => {
    const diagnostics = createWorkerDiagnostics()
    const tab = new InMemoryDiagnostics()
    diagnostics.attach(tab)
    const cause = { errcode: 'M_FORBIDDEN', httpStatus: 403 }
    diagnostics.report(new Error('Error sending event'), { ...context, cause })
    expect(tab.reports[0]?.context).toEqual({ ...context, cause })
  })

  it('keeps the cause of a report that waited for a tab', () => {
    const diagnostics = createWorkerDiagnostics()
    const cause = { errcode: 'M_LIMIT_EXCEEDED', httpStatus: 429 }
    diagnostics.report(new Error('early'), { ...context, cause })
    const tab = new InMemoryDiagnostics()
    diagnostics.attach(tab)
    expect(tab.reports[0]?.context.cause).toEqual(cause)
  })
})

describe('reportServed', () => {
  const served = (error: unknown): InMemoryDiagnostics => {
    const diagnostics = createWorkerDiagnostics()
    const tab = new InMemoryDiagnostics()
    diagnostics.attach(tab)
    diagnostics.reportServed(error, 'session @a:hs.test', 'getOpenIdToken')
    return tab
  }

  it('turns a lost connection into a breadcrumb that names the method, not the account', () => {
    const tab = served(
      new ConnectionError('fetch failed', new TypeError('Failed to fetch'))
    )

    expect(tab.reports).toHaveLength(1)
    expect(tab.reports[0]?.context).toEqual({
      area: 'worker',
      operation: 'warn'
    })
    const { message } = tab.reports[0]?.error as Error
    expect(message).toContain('session.getOpenIdToken')
    expect(message).not.toContain('@a:hs.test')
  })

  it.each([
    ['a TypeError', new TypeError('boom')],
    ['a MatrixError', new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)],
    ['an AbortError', new DOMException('closed', 'AbortError')]
  ])('still reports %s under the method', (_name, error) => {
    const tab = served(error)

    expect(tab.reports).toHaveLength(1)
    expect(tab.reports[0]?.context).toEqual({
      area: 'worker',
      operation: 'session.getOpenIdToken'
    })
  })

  it('turns the keys store taken by another build into a breadcrumb, with no account', () => {
    const diagnostics = createWorkerDiagnostics()
    const tab = new InMemoryDiagnostics()
    diagnostics.attach(tab)
    diagnostics.reportServed(new Error('keys_store_taken'), 'control', 'start')

    expect(tab.reports).toHaveLength(1)
    expect(tab.reports[0]?.context).toEqual({
      area: 'worker',
      operation: 'warn'
    })
    const { message } = tab.reports[0]?.error as Error
    expect(message).toContain('control.start')
    expect(message).not.toContain('@')
  })

  it('still reports another error of control.start as an error', () => {
    const diagnostics = createWorkerDiagnostics()
    const tab = new InMemoryDiagnostics()
    diagnostics.attach(tab)
    diagnostics.reportServed(
      new Error('keys_store_unavailable'),
      'control',
      'start'
    )

    expect(tab.reports[0]?.context).toEqual({
      area: 'worker',
      operation: 'control.start'
    })
  })
})

describe('wireSdkSinks', () => {
  afterEach(() => {
    setSdkErrorSink(() => undefined)
    setSdkWarnSink(() => undefined)
    jest.restoreAllMocks()
  })

  const wired = (): InMemoryDiagnostics => {
    const diagnostics = new InMemoryDiagnostics()
    wireSdkSinks(diagnostics)
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    return diagnostics
  }

  it('reports an error of the SDK with its cause', () => {
    const diagnostics = wired()

    quietLogger.error(
      'Error sending event',
      new MatrixError({ errcode: 'M_FORBIDDEN' }, 403)
    )

    const [report] = diagnostics.reports
    expect((report?.error as Error).message).toBe('Error sending event')
    expect(report?.context).toMatchObject({
      area: 'sdk',
      operation: 'error',
      cause: { errcode: 'M_FORBIDDEN', httpStatus: 403 }
    })
  })

  it('reports a warning of the SDK as a warn, with no cause', () => {
    const diagnostics = wired()

    quietLogger.warn('Sync is slow', { roomId: '!r:hs' })

    expect(diagnostics.reports).toHaveLength(1)
    const [report] = diagnostics.reports
    expect(report?.error).toBeInstanceOf(Error)
    expect((report?.error as Error).message).toBe('Sync is slow')
    expect(report?.context).toEqual({ area: 'sdk', operation: 'warn' })
  })
})
