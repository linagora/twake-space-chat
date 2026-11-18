/**
 * Where the failures nobody expected go (the shared worker, an adapter): to
 * the error reporting of the page, which scrubs them; they leave whatever the consent (D726).
 * Fire and forget: it never throws. Never pass message contents or keys.
 */
export interface Diagnostics {
  report(error: unknown, context: DiagnosticContext): void
}

/** The safe facts of a failure: codes and a class, never a message or a URL. */
export interface DiagnosticCause {
  errcode?: string
  httpStatus?: number
  errorClass?: string
}

export interface DiagnosticContext {
  /** Where: `worker`, `sdk`... */
  area: string
  /** What was going on: `unhandledrejection`, `error`... */
  operation: string
  cause?: DiagnosticCause
}
