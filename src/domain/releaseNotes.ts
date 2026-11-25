import { roomLink } from './permalink'

/**
 * Where « Reload » of the new version dialog lands: the Release notes room
 * of the deployment (`room`, an id or an alias with its server), served at
 * `origin`. The server of `room` is the one to join through, so that a user
 * who is not in it gets its preview and « Join » (D581).
 */
export function releaseNotesTarget(room: string, origin: string): string {
  return roomLink(origin, room, [room.slice(room.indexOf(':') + 1)])
}
