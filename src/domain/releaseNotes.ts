import { roomLink } from './permalink'

export function releaseNotesTarget(room: string, origin: string): string {
  return roomLink(origin, room, [room.slice(room.indexOf(':') + 1)])
}
