import { setSdkErrorSink, setSdkWarnSink } from '@/adapters/matrix/quietLogger'
import { isKeysStoreTaken } from '@/adapters/matrix/storeKey'
import {
  type DiagnosticContext,
  type Diagnostics
} from '@/application/ports/Diagnostics'

import { ACCOUNT_NOT_RUNNING } from './rpc'

const MAX_WAITING = 100

function expectedFailure(error: unknown): string | null {
  if (!(error instanceof Error)) return null
  if (error.name === 'ConnectionError') return 'connection lost'
  if (isKeysStoreTaken(error)) return 'keys store taken'
  if (error.message === ACCOUNT_NOT_RUNNING) return 'account not running'
  return null
}

export function createWorkerDiagnostics(): Diagnostics & {
  attach(tab: Diagnostics): () => void
  reportServed(error: unknown, target: string, method: string): void
} {
  const tabs = new Set<Diagnostics>()
  const waiting: [Error, DiagnosticContext][] = []
  const report = (error: unknown, context: DiagnosticContext): void => {
    const plain = new Error(
      error instanceof Error ? error.message : 'non-error thrown'
    )
    plain.name = error instanceof Error ? error.name : 'NonError'
    const tab = [...tabs].at(-1)
    if (tab) {
      tab.report(plain, context)
      return
    }
    waiting.push([plain, context])
    if (waiting.length > MAX_WAITING) waiting.shift()
  }
  return {
    report,
    reportServed: (error, target, method) => {
      const operation = `${target.replace(/ .*/, '')}.${method}`
      const expected = expectedFailure(error)
      if (expected) {
        report(new Error(`${operation}: ${expected}`), {
          area: 'worker',
          operation: 'warn'
        })
        return
      }
      report(error, { area: 'worker', operation })
    },
    attach: tab => {
      tabs.add(tab)
      for (const [error, context] of waiting.splice(0)) {
        tab.report(error, context)
      }
      return () => tabs.delete(tab)
    }
  }
}

export function wireSdkSinks(diagnostics: Diagnostics): void {
  setSdkErrorSink((message, cause) => {
    diagnostics.report(new Error(message), {
      area: 'sdk',
      operation: 'error',
      cause
    })
  })
  setSdkWarnSink(message => {
    diagnostics.report(new Error(message), { area: 'sdk', operation: 'warn' })
  })
}
