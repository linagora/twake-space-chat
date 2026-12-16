// Files picked together, images and videos, show at once as one gallery with
// the caption, a loader on each tile while it goes up (Bob, 2026-12-15); the
// recipient gets one ready gallery. Nightly only (D411).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('two images and a video sent with a caption make one gallery', async ({
  app,
  browser,
  screen
}) => {
  const name = `Gallery ${String(Date.now())}`
  await createRoom(name, 'Mixed gallery')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  const clip = new URL('../fixtures/clip.mp4', import.meta.url).pathname
  await screen.getByTestId('composer-file').setInputFiles([photo, clip, photo])
  await expect(screen.getByTestId('composer-attachment')).toHaveCount(3)
  await screen.getByTestId('composer-input').fill('Our trip')
  await screen.getByTestId('composer-send').click()

  // At once: one bubble, the three tiles and the caption, never one by one
  const going = screen.getByTestId('outgoing-album')
  await expect(going.getByTestId('outgoing-album-tile')).toHaveCount(3)
  await expect(going).toContainText('Our trip')
  await expect(screen.getByTestId('outgoing-attachment')).toHaveCount(0)

  // Then the album as the recipient gets it, and nothing of the going one
  const album = screen.getByTestId('image-album')
  await expect(album.getByTestId('album-tile')).toHaveCount(3, {
    timeout: 60_000
  })
  await expect(album).toContainText('Our trip')
  await expect(album.getByTestId('video-play')).toHaveCount(1)
  await expect(screen.getByTestId('outgoing-album')).toHaveCount(0)
  await expect(screen.getByTestId('image-album')).toHaveCount(1)
})
