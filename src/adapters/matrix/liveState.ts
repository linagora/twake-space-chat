import { EventTimeline, type Room, type RoomState } from 'matrix-js-sdk'

/** The current state of the room: the end of its live timeline. */
export function liveState(
  room: Room | null | undefined
): RoomState | undefined {
  return room?.getLiveTimeline().getState(EventTimeline.FORWARDS)
}
