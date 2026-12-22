import { type MatrixEvent } from 'matrix-js-sdk'

export function readBody(event: MatrixEvent | undefined): string {
  const body: unknown = event?.getContent().body
  return typeof body === 'string' ? body : ''
}
