import { THREAD_RELATION_TYPE } from 'matrix-js-sdk'
import { type MSC3575RoomData } from 'matrix-js-sdk/lib/sliding-sync'
import { type IStateEvent } from 'matrix-js-sdk/lib/sync-accumulator'

import { isRecord } from '@/domain/json'

function isStateEvent(event: object): event is IStateEvent {
  return 'state_key' in event
}

function isThreadReply(event: { content: Record<string, unknown> }): boolean {
  const relation = event.content['m.relates_to']
  return isRecord(relation) && relation.rel_type === THREAD_RELATION_TYPE.name
}

/**
 * A receipt on a thread reply only reads its thread: the main timeline needs
 * its own latest event.
 */
export function latestMainEvent(
  timeline: Partial<MSC3575RoomData>['timeline']
): { event_id?: string } | undefined {
  return timeline?.findLast(
    event => !isStateEvent(event) && !isThreadReply(event)
  )
}
