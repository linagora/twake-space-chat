// The quick switcher (Ctrl+K) shows the photo of a room on its rows, as the
// room list does, never the initials alone.
import { readFileSync } from 'node:fs'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'
import { createRoom, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname

/** Alice (owner) gives the room a photo: an `m.room.avatar` state event. */
async function aliceSetsRoomPhoto(roomId: string): Promise<void> {
  const alice = await login('alice')
  const upload = await fetch(`${HOMESERVER}/_matrix/media/v3/upload`, {
    method: 'POST',
    headers: { authorization: `Bearer ${alice}`, 'content-type': 'image/png' },
    body: readFileSync(PHOTO)
  })
  if (!upload.ok) throw new Error(`upload ${String(upload.status)}`)
  const { content_uri } = (await upload.json()) as { content_uri: string }
  const state = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.avatar`,
    {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${alice}`,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ url: content_uri })
    }
  )
  if (!state.ok) throw new Error(`avatar ${String(state.status)}`)
}

/** How many options of the switcher naming `name` draw a loaded picture. */
async function pictures(
  { browser }: Pick<Fixtures, 'browser'>,
  name: string
): Promise<number> {
  return browser.evaluate(
    ([wanted]) =>
      [...document.querySelectorAll('[data-testid="switcher-option"]')].filter(
        option =>
          option.textContent?.includes(wanted ?? '') &&
          [...option.querySelectorAll('img')].some(
            img => img.complete && img.naturalWidth > 0
          )
      ).length,
    [name]
  )
}

test('Ctrl+K shows the photo of a room on its row, and on a message found in it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Switcher photo ${String(Date.now())}`
  const word = `lanternfish${String(Date.now())}`
  const roomId = await createRoom(name, `we saw a ${word} today`)
  await aliceSetsRoomPhoto(roomId)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  // The room by its name: a picture, as in the room list
  await browser.keyboard.press('Control+k')
  await screen.getByTestId('switcher-input').fill(name)
  await expect(
    screen.getByTestId('switcher-option').filter({ hasText: name })
  ).toBeVisible({ timeout: 10_000 })
  await expect
    .poll(() => pictures({ browser }, name), { timeout: 15_000 })
    .toBe(1)

  // A message of the room by its words: the row carries the room photo too
  await screen.getByTestId('switcher-input').fill(word)
  await expect(
    screen.getByTestId('switcher-option').filter({ hasText: name })
  ).toBeVisible({ timeout: 15_000 })
  await expect
    .poll(() => pictures({ browser }, name), { timeout: 15_000 })
    .toBe(1)
})
