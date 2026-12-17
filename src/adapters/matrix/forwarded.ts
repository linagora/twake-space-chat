import { type MatrixEvent } from 'matrix-js-sdk'

import { FORWARDED_KEY } from '@/domain/extensions'

export const MSC2723_FORWARDED_KEYS = [
  'm.forwarded',
  'com.famedly.app.forwarded'
] as const

export function isForwarded(event: MatrixEvent): boolean {
  const content = event.getOriginalContent()
  return [FORWARDED_KEY, ...MSC2723_FORWARDED_KEYS].some(
    key => content[key] !== undefined
  )
}
