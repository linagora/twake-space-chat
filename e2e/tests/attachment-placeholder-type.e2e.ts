// The Flutter client types a video outside its list « file/video », as an
// `m.file` (DECISION.md D557): Chat plays it. A file stays a chip, spaced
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
const CLIP = new URL('../fixtures/clip.webm', import.meta.url).pathname

/** Bob sends a file, with the content the Flutter client gives. */
async function bobSends(
  roomId: string,
  filename: string,
  mimetype: string,
  caption: string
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
        body: caption,
        filename,
        url: content_uri,
        info: { mimetype, size: data.length }
      })
    }
  )
  if (!send.ok) throw new Error(`send ${String(send.status)}`)
}

test('a .webm the Flutter client typed « file/video » plays in the viewer', async ({
  app,
  browser,
  screen
}) => {
  const name = `Placeholder video ${String(Date.now())}`
  const roomId = await createRoom(name, 'Here comes a video')
  await bobSends(roomId, 'clip.webm', 'file/video', 'Look at this')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByTestId('video-preview')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('video-play').click()
  await expect(screen.getByTestId('image-viewer')).toBeVisible({
    timeout: 30_000
  })
  await expect
    .poll(
      () =>
        browser.evaluate(() => {
          const video = document.querySelector<HTMLVideoElement>(
            '[data-testid="image-viewer"] video'
          )
          return video !== null && video.error === null && video.readyState >= 2
        }),
      { timeout: 15_000 }
    )
    .toBe(true)
})

test('the chip of a file keeps its distance from the words of its message alone', async ({
  app,
  browser,
  screen
}) => {
  const name = `Chip spacing ${String(Date.now())}`
  const roomId = await createRoom(name, 'Here come two files')
  await bobSends(roomId, 'captioned.zip', 'application/zip', 'Look at this')
  await bobSends(roomId, 'bare.zip', 'application/zip', '')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const captioned = screen.getByRole('button', { name: /captioned\.zip/ })
  await expect(captioned).toBeVisible({ timeout: 30_000 })
  await expect(captioned).toHaveCSS('margin-top', '8px')
  const bare = screen.getByRole('button', { name: /bare\.zip/ })
  await expect(bare).toBeVisible({ timeout: 30_000 })
  await expect(bare).toHaveCSS('margin-top', '0px')
})
