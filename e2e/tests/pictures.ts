import { readFileSync } from 'node:fs'

import { login } from './rooms'

const HOMESERVER = 'http://127.0.0.1:8008'
const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname

let sent = 0

/** Bob sends two pictures, one right after the other: an album of someone
 * else, drawn on the left. Its caption goes with the last one (D89). */
export async function bobSendsTwoPictures(
  roomId: string,
  caption?: string
): Promise<void> {
  const bob = await login('bob')
  for (const name of ['a1.png', 'a2.png']) {
    const upload = await fetch(`${HOMESERVER}/_matrix/media/v3/upload`, {
      method: 'POST',
      headers: { authorization: `Bearer ${bob}`, 'content-type': 'image/png' },
      body: readFileSync(PHOTO)
    })
    if (!upload.ok) throw new Error(`upload ${String(upload.status)}`)
    const { content_uri } = (await upload.json()) as { content_uri: string }
    sent += 1
    const send = await fetch(
      `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/album${String(Date.now())}${String(sent)}`,
      {
        method: 'PUT',
        headers: {
          authorization: `Bearer ${bob}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          msgtype: 'm.image',
          body: name,
          ...(caption &&
            name === 'a2.png' && { body: caption, filename: name }),
          url: content_uri,
          info: { mimetype: 'image/png', w: 64, h: 48, size: 1000 }
        })
      }
    )
    if (!send.ok) throw new Error(`send ${String(send.status)}`)
  }
}
