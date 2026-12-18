import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'

export const ROOMS = [
  {
    config: 'config-dev.json',
    room: '!jeiFXZzLWIJuPkhYVl:space.twake-dev.lin-saas.com'
  }, // Twake Chat Dev - Release Notes
  { config: 'config.json', room: '!lyAVTXjCqbvxdiukxh:linagora.com' }
]

export const readConfig = config =>
  JSON.parse(readFileSync(`${homedir()}/.config/matrix-room/${config}`, 'utf8'))

export async function assertClearRoom(cfg, room) {
  const r = await fetch(
    `${cfg.homeserver}/_matrix/client/v3/rooms/${encodeURIComponent(room)}/state/m.room.encryption/`,
    {
      headers: { authorization: `Bearer ${cfg.access_token}` }
    }
  )
  if (r.status === 404) return
  throw new Error(
    r.status === 200
      ? `${room} is encrypted: these scripts only send in the clear`
      : `${room}: encryption state unreadable (${r.status})`
  )
}
