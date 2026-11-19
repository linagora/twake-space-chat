import { type MatrixEvent } from 'matrix-js-sdk'

import { FORWARDED_KEY } from '@/domain/extensions'

/** The names of MSC2723 (open): origin room and sender, never kept on a copy. */
export const MSC2723_FORWARDED_KEYS = [
  'm.forwarded',
  'com.famedly.app.forwarded'
] as const

/**
 * The message is a forward: its first content carries our mark or one of
 * MSC2723. Read from the original content, as an edit (`m.new_content`) of a
 * forward stays a forward.
 */
export function isForwarded(event: MatrixEvent): boolean {
  const content = event.getOriginalContent()
  return [FORWARDED_KEY, ...MSC2723_FORWARDED_KEYS].some(
    key => content[key] !== undefined
  )
}
