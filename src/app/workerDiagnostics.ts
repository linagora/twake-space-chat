import { setSdkErrorSink, setSdkWarnSink } from '@/adapters/matrix/quietLogger'
import { isKeysStoreTaken } from '@/adapters/matrix/storeKey'
import {
  type DiagnosticContext,
  type Diagnostics
} from '@/application/ports/Diagnostics'

import { ACCOUNT_NOT_RUNNING } from './rpc'

const MAX_WAITING = 100

/** What a served method met that is no bug, or null. */
function expectedFailure(error: unknown): string | null {
  if (!(error instanceof Error)) return null
  // By name: the SDK writes it as a literal, which the build keeps
  if (error.name === 'ConnectionError') return 'connection lost'
  if (isKeysStoreTaken(error)) return 'keys store taken'
  if (error.message === ACCOUNT_NOT_RUNNING) return 'account not running'
  return null
}

/**
 * The diagnostics of the shared worker: it reports through a tab, which
 * holds the error reporting. While no tab is attached the reports wait, the
 * newest 100, and go to the next one. A report crosses the port as a plain
 * error of name and message, which clones whatever the failure was.
 */
export function createWorkerDiagnostics(): Diagnostics & {
  attach(tab: Diagnostics): () => void
  /**
   * A method the worker serves threw: the page reports it too, though its
   * caller may swallow the rejection. The method name alone, never the
   * account or the arguments (D40). A lost connection, or the keys store taken by
   * another build (D124, the page reloads), or a call on an account the worker
   * does not run (a worker WebKit relaunched, Sentry 432), is no bug: it leaves a breadcrumb
   * (operation `warn`), the trail of a later error.
   */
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

/**
 * The SDK's errors go to the page as reports, its warnings as breadcrumbs
 * (operation `warn`): the trail of the error that follows, no issue of their own.
 */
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
