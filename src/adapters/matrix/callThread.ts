import { type MatrixEvent } from 'matrix-js-sdk'

import { CALL_THREAD_KEY } from '@/domain/extensions'

export { CALL_THREAD_KEY }

export function isCallThreadRoot(event: MatrixEvent): boolean {
  return event.getContent()[CALL_THREAD_KEY] !== undefined
}
