import { EventTimeline, type Room, type RoomState } from 'matrix-js-sdk'

export function liveState(
  room: Room | null | undefined
): RoomState | undefined {
  return room?.getLiveTimeline().getState(EventTimeline.FORWARDS)
}
