// The Flutter client types a video it does not know « file/video », as an
// `m.file` (DECISION.md Dxxx): Chat plays it. A file stays a chip, spaced
// from the words of its message.
import { readFileSync } from 'node:fs'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
const CLIP = new URL('../fixtures/clip.mp4', import.meta.url).pathname

/** Bob sends a file with a caption, with the content the Flutter client gives. */
async function bobSends(
  roomId: string,
  filename: string,
  mimetype: string
): Promise<void> {
  const bob = await login('bob')
  const data = readFileSync(CLIP)
  const upload = await fetch(`${HOMESERVER}/_matrix/media/v3/upload`, {
    method: 'POST',
    headers: { authorization: `Bearer ${bob}`, 'content-type': mimetype },
    body: data
  })
  if (!upload.ok) throw new Error(`upload ${String(upload.status)}`)
  const { content_uri } = (await upload.json()) as { content_uri: string }
  const send = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/file${String(Date.now())}`,
    {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${bob}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        msgtype: 'm.file',
        body: 'Look at this',
        filename,
        url: content_uri,
        info: { mimetype, size: data.length }
      })
    }
  )
  if (!send.ok) throw new Error(`send ${String(send.status)}`)
}

test('a video the Flutter client typed « file/video » shows as a video', async fixtures => {
  const { screen } = fixtures
  const name = `Placeholder video ${String(Date.now())}`
  const roomId = await createRoom(name, 'Here comes a video')
  await bobSends(roomId, 'clip.mp4', 'file/video')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await expect(screen.getByTestId('video-preview')).toBeVisible({
    timeout: 30_000
  })
  await expect(
    screen.getByTestId('message').getByRole('button', { name: /clip\.mp4 ·/ })
  ).toHaveCount(0)
})

test('the chip of a file keeps its distance from the words of its message', async fixtures => {
  const { screen } = fixtures
  const name = `Chip spacing ${String(Date.now())}`
  const roomId = await createRoom(name, 'Here comes a file')
  await bobSends(roomId, 'archive.bin', 'application/zip')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const chip = screen.getByRole('button', { name: /archive\.bin/ })
  await expect(chip).toBeVisible({ timeout: 30_000 })
  await expect(chip).toHaveCSS('margin-top', '8px')
})
