import { InMemoryDiagnostics } from '@/adapters/memory/InMemoryDiagnostics'

import { createWorkerDiagnostics } from './workerDiagnostics'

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
