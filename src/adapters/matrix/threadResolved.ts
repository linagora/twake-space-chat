import { type Room } from 'matrix-js-sdk'

import { THREAD_RESOLVED } from '@/domain/extensions'
import { isRecord } from '@/domain/json'

import { liveState } from './liveState'

export { THREAD_RESOLVED }

function isResolvedContent(content: unknown): boolean {
  return isRecord(content) && content.resolved === true
}

export function readResolvedThreadIds(room: Room): ReadonlySet<string> {
  const events = liveState(room)?.getStateEvents(THREAD_RESOLVED) ?? []
  return new Set(
    events
      .filter(event => isResolvedContent(event.getContent()))
      .map(event => event.getStateKey() ?? '')
  )
}
