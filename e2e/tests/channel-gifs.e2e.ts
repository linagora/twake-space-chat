// The owner of a channel turns its GIFs off (DECISION.md D146): no GIF
// button, a GIF file is refused, and every GIF of the room shows as a
// notice, an album of GIFs too. The proxy of the GIFs (D63) is answered
// here, for its button.
import { readFileSync } from 'node:fs'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, openRoomEdit, showRoomInfo, signIn } from './flows'
import { createRoom, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
const PROXY = 'https://proxy.twake.test'
const GIF = new URL('../fixtures/pixel.gif', import.meta.url).pathname
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-matrix-server-name',
  'access-control-allow-methods': 'GET'
}

let sent = 0

/** Bob sends a GIF file, as any client would: an `m.image` in `image/gif`. */
async function bobSendsGif(bob: string, roomId: string): Promise<void> {
  const upload = await fetch(`${HOMESERVER}/_matrix/media/v3/upload`, {
    method: 'POST',
    headers: { authorization: `Bearer ${bob}`, 'content-type': 'image/gif' },
    body: readFileSync(GIF)
  })
  if (!upload.ok) throw new Error(`upload ${String(upload.status)}`)
  const { content_uri } = (await upload.json()) as { content_uri: string }
  // Two sends in the same millisecond keep apart: the id makes them one
  sent += 1
  const send = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/gif${String(Date.now())}${String(sent)}`,
    {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${bob}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({
        msgtype: 'm.image',
        body: 'dance.gif',
        url: content_uri,
        info: { mimetype: 'image/gif', w: 1, h: 1, size: 35 }
      })
    }
  )
  if (!send.ok) throw new Error(`send ${String(send.status)}`)
}

async function gifsState(alice: string, roomId: string): Promise<unknown> {
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/app.twake.chat.gifs/`,
    { headers: { authorization: `Bearer ${alice}` } }
  )
  return response.ok ? response.json() : null
}

test('the owner turns the GIFs of a channel off: no button, no GIF file, every GIF hidden', async ({
  app,
  browser,
  screen
}) => {
  const name = `No gifs ${String(Date.now())}`
  const roomId = await createRoom(name, 'Here come two GIFs')
  const bob = await login('bob')
  await bobSendsGif(bob, roomId)
  await bobSendsGif(bob, roomId)
  // Once: each login is a new device of alice
  const alice = await login('alice')
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        `window.HOMESERVER_URL = '${HOMESERVER}'`,
        `window.TWAKE_PROXY_URL = '${PROXY}'`
      ].join('\n')
    })
  )
  await browser.route(`${PROXY}/**`, route =>
    route.request.method === 'OPTIONS'
      ? route.fulfill({ status: 204, headers: cors })
      : route.fulfill({
          status: 200,
          headers: cors,
          json: {
            modules: {
              gif: {
                provider: 'klipy',
                mediaProxied: true,
                attribution: {
                  name: 'KLIPY',
                  url: 'https://klipy.com',
                  searchPlaceholder: 'Search KLIPY'
                }
              }
            }
          }
        })
  )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // On by default: the two GIFs make an album, the button is there
  const album = screen.getByTestId('image-album')
  await expect(album.getByTestId('album-tile')).toHaveCount(2, {
    timeout: 30_000
  })
  await expect(
    album.getByTestId('image-preview').first().getByRole('img')
  ).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('composer-emoji').click()
  await expect(screen.getByTestId('picker-tab-gif')).toBeVisible()
  await browser.keyboard.press('Escape')

  await showRoomInfo({ screen })
  await openRoomEdit({ screen })
  const gifs = screen.getByTestId('channel-gifs')
  await expect(gifs).toBeChecked()
  await gifs.click()
  await expect(gifs).not.toBeChecked()
  await expect(screen.getByTestId('edit-room')).toContainText(
    'GIFs are turned off in this channel'
  )
  await expect.poll(() => gifsState(alice, roomId)).toEqual({ enabled: false })
  await expectNoAxeViolations(browser)
  await screen.getByTestId('edit-room-back').click()
  await screen.getByTestId('info-back').click()

  // Off: each GIF is a notice, out of the album; the button is gone
  await expect(screen.getByTestId('gif-hidden')).toHaveCount(2, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('gif-hidden').first()).toContainText(
    'GIF hidden'
  )
  await expect(screen.getByTestId('image-album')).toHaveCount(0)
  await expect(screen.getByTestId('image-preview')).toHaveCount(0)
  await screen.getByTestId('composer-emoji').click()
  await expect(screen.getByTestId('emoji-picker')).toBeVisible()
  await expect(screen.getByTestId('picker-tab-gif')).toHaveCount(0)
  await browser.keyboard.press('Escape')
  // A GIF file is refused, and says so
  await screen.getByTestId('composer-file').setInputFiles(GIF)
  await expect(screen.getByTestId('composer-attachment')).toHaveCount(0)
  await expect(screen.getByRole('alert')).toContainText(
    'GIFs are turned off in this channel'
  )

  // On again: the album shows anew
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })
  await screen.getByTestId('channel-gifs').click()
  await expect.poll(() => gifsState(alice, roomId)).toEqual({ enabled: true })
  await screen.getByTestId('edit-room-back').click()
  await screen.getByTestId('info-back').click()
  await expect(album.getByTestId('album-tile')).toHaveCount(2, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('gif-hidden')).toHaveCount(0)
})
