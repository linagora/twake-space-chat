import { type MatrixEvent, type Room } from 'matrix-js-sdk'

import { type CallLine } from '@/domain/callLine'

import { isQuietCall, liveMemberEvents } from './callRing'

/**
 * The card of each call started without ringing: incoming for the others,
 * outgoing for the caller, going on while someone is in the call and it is
 * the latest of its kind, ended after. Nobody was rung: never missed.
 */
export function readQuietCards(
  room: Room,
  userId: string,
  events: readonly MatrixEvent[],
  now: number = Date.now()
): Map<MatrixEvent, CallLine> {
  const quiet = events.filter(
    event => isQuietCall(event) && !event.isRedacted()
  )
  const latestAt = Math.max(...quiet.map(event => event.getTs()))
  const isOn = liveMemberEvents(room, now).length > 0
  return new Map(
    quiet.map(event => [
      event,
      {
        direction: event.getSender() === userId ? 'outgoing' : 'incoming',
        isVideo: event.getContent()['m.call.intent'] === 'video',
        outcome: isOn && event.getTs() === latestAt ? 'ongoing' : 'ended',
        isQuiet: true
      }
    ])
  )
}
