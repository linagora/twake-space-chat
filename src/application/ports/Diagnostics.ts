/**
 * Where the failures nobody expected go (the shared worker, an adapter): to
 * the error reporting of the page, which scrubs them and follows the consent.
 * Fire and forget: it never throws. Never pass message contents or keys.
 */
export interface Diagnostics {
  report(error: unknown, context: DiagnosticContext): void
}

export interface DiagnosticContext {
  /** Where: `worker`, `sdk`... */
  area: string
  /** What was going on: `unhandledrejection`, `error`... */
  operation: string
}
