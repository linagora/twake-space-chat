import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('three images picked at once go in one dialog and make one album', async ({
  app,
  browser,
  screen
}) => {
  const name = `Album ${String(Date.now())}`
  await createRoom(name, 'Holiday pictures')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  await screen.getByTestId('composer-file').setInputFiles([photo, photo, photo])
  await expect(screen.getByTestId('composer-attachment')).toHaveCount(3)
  await screen.getByTestId('composer-input').fill('Our trip')
  await screen.getByTestId('composer-send').click()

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

  const tile = album.getByTestId('album-tile').nth(1)
  await tile.hover()
  await tile.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-delete')).toBeVisible()
  await expect(screen.getByTestId('message-start-thread')).toBeVisible()
  await screen.getByRole('toolbar').getByRole('button').first().click()
  await expect(tile.getByTestId('reaction')).toHaveCount(1)

  await browser.keyboard.press('Escape')
  await tile.getByTestId('image-preview').click({ button: 'right' })
  await expect(screen.getByTestId('message-delete')).toBeVisible()
})

test('a reaction picked from the caption shows under the bubble, not on the last image', async ({
  app,
  browser,
  screen
}) => {
  const name = `Album caption ${String(Date.now())}`
  await createRoom(name, 'Captioned pictures')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  await screen.getByTestId('composer-file').setInputFiles([photo, photo])
  await screen.getByTestId('composer-input').fill('Our trip')
  await screen.getByTestId('composer-send').click()
  const album = screen.getByTestId('image-album')
  const tiles = album.getByTestId('album-tile')
  await expect(tiles).toHaveCount(2, { timeout: 30_000 })

  await album.getByText('Our trip').click({ button: 'right' })
  await expect(screen.getByTestId('message-delete')).toBeVisible()
  await screen
    .getByRole('toolbar')
    .getByRole('button', { name: 'React with 👍' })
    .click()

  await expect(album.getByTestId('reaction')).toHaveCount(1, {
    timeout: 15_000
  })
  await expect(album.getByTestId('reaction')).toContainText('👍')
  await expect(tiles.nth(1).getByTestId('reaction')).toHaveCount(0)
  await expect(tiles.nth(0).getByTestId('reaction')).toHaveCount(0)
})

test('two separate sends make two bubbles, not one album (#567)', async ({
  app,
  browser,
  screen
}) => {
  const name = `Two sends ${String(Date.now())}`
  await createRoom(name, 'Two sends')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  const sendPhotos = async (count: number): Promise<void> => {
    await screen
      .getByTestId('composer-file')
      .setInputFiles(Array.from({ length: count }, () => photo))
    await screen.getByTestId('composer-send').click()
  }
  await sendPhotos(2)
  await expect(screen.getByTestId('album-tile')).toHaveCount(2, {
    timeout: 30_000
  })
  await sendPhotos(2)

  await expect(screen.getByTestId('image-album')).toHaveCount(2, {
    timeout: 30_000
  })
  await expect(
    screen.getByTestId('image-album').last().getByTestId('album-tile')
  ).toHaveCount(2)
})

test('forwarding a tile of an album forwards the whole album', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const from = `Album from ${stamp}`
  const to = `Album to ${stamp}`
  await createRoom(from, 'Pictures to share')
  await createRoom(to, 'Waiting for pictures')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, from)

  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  await screen.getByTestId('composer-file').setInputFiles([photo, photo, photo])
  await screen.getByTestId('composer-send').click()
  const tiles = screen.getByTestId('image-album').getByTestId('album-tile')
  await expect(tiles).toHaveCount(3, { timeout: 30_000 })

  const tile = tiles.nth(1)
  await tile.hover()
  await tile.getByTestId('message-more').click()
  await screen.getByTestId('message-forward').click()
  await screen.getByTestId('forward-filter').fill(to)
  await screen
    .getByTestId('forward-rooms')
    .getByTestId('forward-room')
    .filter({ hasText: to })
    .click()
  await screen.getByTestId('forward-send').click()

  await expect(screen.getByTestId('message-forwarded-mark')).toHaveCount(0)

  await openRoom({ screen }, to)
  await expect(
    screen.getByTestId('image-album').getByTestId('album-tile')
  ).toHaveCount(3, { timeout: 30_000 })
  await expect(screen.getByTestId('message-forwarded-mark')).toHaveCount(1)
  await expect(
    screen.getByTestId('image-album').getByTestId('message-forwarded-mark')
  ).toContainText('Forwarded message')
})
