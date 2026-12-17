export interface Diagnostics {
  report(error: unknown, context: DiagnosticContext): void
}

export interface DiagnosticCause {
  errcode?: string
  httpStatus?: number
  errorClass?: string
  eventType?: string
  storageLeft?: string
}

export interface DiagnosticContext {
  area: string
  operation: string
  cause?: DiagnosticCause
}
