// Images sent together show as one album, a grid in one bubble (D89); each
// tile stays a message: it opens large and keeps its own menu.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('three images picked at once make one album', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Album ${String(Date.now())}`
  await createRoom(name, 'Holiday pictures')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  await screen.getByTestId('composer-file').setInputFiles([photo, photo, photo])
  // Each file is confirmed in its dialog, without a caption
  for (let sent = 0; sent < 3; sent++) {
    await screen.getByTestId('attachment-send').click()
  }

  const album = screen.getByTestId('image-album')
  await expect(album.getByTestId('album-tile')).toHaveCount(3, {
    timeout: 30_000
  })
  await expect(
    album.getByTestId('image-preview').first().getByRole('img')
  ).toBeVisible({
    timeout: 30_000
  })
  await album.getByTestId('image-preview').first().click()
  await expect(screen.getByRole('dialog')).toBeVisible()
  await browser.keyboard.press('Escape')

  // A tile keeps the menu of its message
  await album.getByTestId('album-tile').nth(1).hover()
  await album
    .getByTestId('album-tile')
    .nth(1)
    .getByTestId('message-more')
    .click()
  await expect(screen.getByTestId('message-delete')).toBeVisible()
  await browser.keyboard.press('Escape')
})
