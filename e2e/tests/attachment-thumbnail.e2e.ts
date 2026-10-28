import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom, login } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const LARGE_PHOTO = new URL('../fixtures/large-photo.png', import.meta.url)
  .pathname

/** The `info` of the last image of the room, as other clients read it. */
async function lastImageInfo(
  roomId: string
): Promise<Record<string, unknown> | null> {
  const token = await login('alice')
  const response = await fetch(
    `http://127.0.0.1:8008/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=10`,
    { headers: { authorization: `Bearer ${token}` } }
  )
  const { chunk } = (await response.json()) as {
    chunk: { type: string; content: { msgtype?: string; info?: unknown } }[]
  }
  const image = chunk.find(event => event.content.msgtype === 'm.image')
  return (image?.content.info as Record<string, unknown> | undefined) ?? null
}

test('a large photo goes with a thumbnail other clients preview', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Thumbnail ${stamp}`, `Photos ${stamp}`)
  await signIn(fixtures)
  await openRoom(fixtures, `Thumbnail ${stamp}`)

  await screen.getByTestId('composer-file').setInputFiles(LARGE_PHOTO)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
  await expect(screen.getByTestId('image-preview')).toBeVisible({
    timeout: 30_000
  })

  // At most 800x600, ratio kept: 1600x1200 gives 800x600
  await expect
    .poll(async () => (await lastImageInfo(roomId))?.thumbnail_info, {
      timeout: 30_000
    })
    .toMatchObject({ w: 800, h: 600, mimetype: 'image/jpeg' })
  expect(typeof (await lastImageInfo(roomId))?.thumbnail_url).toBe('string')
})
