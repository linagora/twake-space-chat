import {
  type DiagnosticContext,
  type Diagnostics
} from '@/application/ports/Diagnostics'

const MAX_WAITING = 100

/**
 * The diagnostics of the shared worker: it reports through a tab, which
 * holds the error reporting. While no tab is attached the reports wait, the
 * newest 100, and go to the next one. A report crosses the port as a plain
 * error of name and message, which clones whatever the failure was.
 */
export function createWorkerDiagnostics(): Diagnostics & {
  attach(tab: Diagnostics): () => void
} {
  const tabs = new Set<Diagnostics>()
  const waiting: [Error, DiagnosticContext][] = []
  return {
    report: (error, context) => {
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
