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

test('three images picked at once go in one dialog and make one album', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Album ${String(Date.now())}`
  await createRoom(name, 'Holiday pictures')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  await screen.getByTestId('composer-file').setInputFiles([photo, photo, photo])
  // One dialog for the three, one caption for the album
  const dialog = screen.getByTestId('attachment-dialog')
  await expect(dialog).toContainText('Send 3 files')
  await expect(dialog.getByTestId('attachment-image')).toHaveCount(3)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-input')
    .fill('Our trip')
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()

  const album = screen.getByTestId('image-album')
  await expect(album.getByTestId('album-tile')).toHaveCount(3, {
    timeout: 30_000
  })
  await expect(album).toContainText('Our trip')
  await expect(
    album.getByTestId('image-preview').first().getByRole('img')
  ).toBeVisible({ timeout: 30_000 })
  await album.getByTestId('image-preview').first().click()
  await expect(screen.getByRole('dialog')).toBeVisible()
  await browser.keyboard.press('Escape')

  // A tile keeps the menu of its message: a reaction, a thread
  const tile = album.getByTestId('album-tile').nth(1)
  await tile.hover()
  await tile.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-delete')).toBeVisible()
  await expect(screen.getByTestId('message-start-thread')).toBeVisible()
  // The first quick reaction, whichever the recent ones make it
  await screen.getByRole('toolbar').getByRole('button').first().click()
  await expect(tile.getByTestId('reaction')).toHaveCount(1)

  // A right click on a tile opens that same menu
  await browser.keyboard.press('Escape')
  await tile.getByTestId('image-preview').click({ button: 'right' })
  await expect(screen.getByTestId('message-delete')).toBeVisible()
})

test('two separate sends make two bubbles, not one album (#567)', async fixtures => {
  const { screen } = fixtures
  const name = `Two sends ${String(Date.now())}`
  await createRoom(name, 'Two sends')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  const sendPhotos = async (count: number): Promise<void> => {
    await screen
      .getByTestId('composer-file')
      .setInputFiles(Array.from({ length: count }, () => photo))
    await screen
      .getByTestId('attachment-dialog')
      .getByTestId('composer-send')
      .click()
  }
  await sendPhotos(2)
  await expect(screen.getByTestId('album-tile')).toHaveCount(2, {
    timeout: 30_000
  })
  await sendPhotos(2)

  // Within the minute, yet each send keeps its own album
  await expect(screen.getByTestId('image-album')).toHaveCount(2, {
    timeout: 30_000
  })
  await expect(
    screen.getByTestId('image-album').last().getByTestId('album-tile')
  ).toHaveCount(2)
})
