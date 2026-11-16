// Issue #1246: a bubble of several images (an album) shows no actions on
// hover; only a right click opens the menu. The pointer on the bubble (here at
// its top left, on no image) shows the quick reactions, Reply and « … » as on
// any other message, and « … » opens the menu without a right click.
// Written, not run here: the e2e suite runs at night (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the pointer on an album bubble, off its images, shows the actions of a message', async fixtures => {
  const { screen } = fixtures
  const name = `Album bubble hover ${String(Date.now())}`
  await createRoom(name, 'Two pictures')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  await screen.getByTestId('composer-file').setInputFiles([photo, photo])
  await screen.getByTestId('composer-send').click()
  const album = screen.getByTestId('image-album')
  await expect(album.getByTestId('album-tile')).toHaveCount(2, {
    timeout: 30_000
  })

  // The corner of the bubble: no image under the pointer
  await album.getByTestId('message-bubble').hover({ position: { x: 2, y: 2 } })
  await expect(
    album.getByRole('button', { name: 'Reply' }).first()
  ).toBeVisible()
  await expect(
    album.getByTestId('message-hover-reactions').first()
  ).toBeVisible()

  // « … » opens the menu, no right click
  await album.getByTestId('message-more').first().click()
  await expect(screen.getByRole('menu')).toBeVisible()
})
