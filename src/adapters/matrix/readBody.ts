import { type MatrixEvent } from 'matrix-js-sdk'

/** The `body` of an event as text, empty when it has none. */
export function readBody(event: MatrixEvent | undefined): string {
  const body: unknown = event?.getContent().body
  return typeof body === 'string' ? body : ''
}
