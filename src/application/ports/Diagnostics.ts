/**
 * Where the failures nobody expected go (the shared worker, an adapter): to
 * the error reporting of the page, which scrubs them; they leave whatever the consent (D728).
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
  /** The kind of send the server refused: an event type or `redact`, no id. */
  eventType?: string
  /**
   * How much storage the browser had left when it closed the keys store, as
   * a coarse class (`StorageLeft` of `watchKeysStore`), never the amounts.
   */
  storageLeft?: string
}

export interface DiagnosticContext {
  /** Where: `worker`, `sdk`... */
  area: string
  /** What was going on: `unhandledrejection`, `error`..., `warn` (a breadcrumb). */
  operation: string
  cause?: DiagnosticCause
}
