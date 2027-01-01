import { Direction, type MatrixClient, type Thread } from 'matrix-js-sdk'

import { REQUEST_TIMEOUT_MS } from '@/adapters/http'
import { expected } from '@/domain/expected'

import { withinDeadline } from './directWorld'

const HISTORY_PAGE_SIZE = 30

// The SDK puts no limit on this request, and a connection cut during a sleep
// may never answer: the replies already held are read without it.
export async function loadThreadPage(
  client: MatrixClient,
  thread: Thread,
  onLate: () => void
): Promise<void> {
  if (!thread.liveTimeline.getPaginationToken(Direction.Backward)) return
  let isLate = false
  const page = client
    .paginateEventTimeline(thread.liveTimeline, {
      backwards: true,
      limit: HISTORY_PAGE_SIZE
    })
    .then(() => {
      if (isLate) onLate()
      return undefined
    })
    .catch(expected('the replies already held are shown'))
  const wait = withinDeadline(page, Date.now() + REQUEST_TIMEOUT_MS)
  await wait.catch(expected('told by onLate once it answers'))
  isLate = true
}
