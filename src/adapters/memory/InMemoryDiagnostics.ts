import {
  type DiagnosticContext,
  type Diagnostics
} from '@/application/ports/Diagnostics'

/** Keeps the reports in memory: for tests. */
export class InMemoryDiagnostics implements Diagnostics {
  readonly reports: { error: unknown; context: DiagnosticContext }[] = []

  report(error: unknown, context: DiagnosticContext): void {
    this.reports.push({ error, context })
  }
}
