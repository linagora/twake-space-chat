import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  bobReadsLastContent,
  createRoom,
  inviteAs,
  joinAs,
  login,
  registerStranger
} from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname
const NOTES = new URL('../fixtures/notes.txt', import.meta.url).pathname

test('the text typed before attaching a photo stays, and becomes its caption, in one message', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const typed = `Our new office ${stamp}`
  const roomId = await createRoom(`Caption draft ${stamp}`, 'Show me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Caption draft ${stamp}`)

  await screen.getByTestId('composer-input').fill(typed)
  await screen.getByTestId('composer-file').setInputFiles(PHOTO)

  // No dialog: the photo waits above the field, which keeps its text
  await expect(screen.getByTestId('composer-attachment')).toBeVisible()
  await expect(screen.getByTestId('attachment-dialog')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toHaveText(typed)
  // Nothing left before Send
  expect((await bobReadsLastContent(roomId)).body).toBe('Show me')

  await screen.getByTestId('composer-send').click()

  // One message: the image with that text; the composer is empty again
  await expect(
    screen.getByTestId('image-preview').getByRole('img')
  ).toBeVisible({ timeout: 30_000 })
  await expect(
    screen.getByTestId('message').filter({ hasText: typed })
  ).toHaveCount(1)
  await expect(screen.getByTestId('composer-input')).toHaveText('')
  await expect(screen.getByTestId('composer-attachment')).toHaveCount(0)
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 15_000 })
    .toMatchObject({ msgtype: 'm.image', body: typed, filename: 'photo.png' })
})

test('a photo waits as a square above the field: it opens alone in the viewer, and its cross removes it without sending', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Caption square ${stamp}`, 'Show me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Caption square ${stamp}`)

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  const tile = screen.getByTestId('composer-attachment')
  await expect(tile.getByRole('img')).toBeVisible()

  // The square opens the picture, alone: no way through the room's images
  await tile.getByRole('button', { name: 'Open photo.png' }).click()
  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer).toBeVisible()
  await expect(
    viewer.getByRole('button', { name: /next|previous/i })
  ).toHaveCount(0)
  await viewer.getByRole('button', { name: 'Close' }).click()
  await expect(viewer).toHaveCount(0)
  await expect(tile).toBeVisible()

  // The cross takes it off; the field has the focus again; nothing is sent
  await tile.getByRole('button', { name: 'Remove photo.png' }).click()
  await expect(tile).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toBeFocused()
  await expect(screen.getByTestId('image-preview')).toHaveCount(0)
  expect((await bobReadsLastContent(roomId)).body).toBe('Show me')
})

test('several files make several squares, and the text goes with the last one as the caption of one album', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Caption album ${stamp}`, 'Show me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Caption album ${stamp}`)

  await screen.getByTestId('composer-file').setInputFiles([PHOTO, PHOTO])
  await expect(screen.getByTestId('composer-attachment')).toHaveCount(2)
  await screen.getByTestId('composer-input').fill(`Two photos ${stamp}`)
  // Taking one off leaves the other
  await screen
    .getByTestId('composer-attachment')
    .first()
    .getByRole('button', { name: 'Remove photo.png' })
    .click()
  await expect(screen.getByTestId('composer-attachment')).toHaveCount(1)
  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await expect(screen.getByTestId('composer-attachment')).toHaveCount(2)
  await screen.getByTestId('composer-send').click()

  await expect(screen.getByTestId('image-album')).toBeVisible({
    timeout: 30_000
  })
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 30_000 })
    .toMatchObject({ msgtype: 'm.image', body: `Two photos ${stamp}` })
})

test('a file that is not a picture waits as a square with an icon and its name, which opens no viewer', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Caption file ${stamp}`, 'Show me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Caption file ${stamp}`)

  await screen.getByTestId('composer-file').setInputFiles(NOTES)

  const tile = screen.getByTestId('composer-attachment')
  await expect(tile).toContainText('notes.txt')
  await expect(tile.getByRole('img')).toHaveCount(0)
  await expect(
    tile.getByRole('button', { name: 'Open notes.txt' })
  ).toHaveCount(0)

  // A file goes without a caption
  await screen.getByTestId('composer-send').click()
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 30_000 })
    .toMatchObject({ msgtype: 'm.file', filename: 'notes.txt' })
})

test('a user mentions someone in the caption of a photo', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Caption mention ${stamp}`, 'Show me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Caption mention ${stamp}`)

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  const caption = screen.getByTestId('composer-input')
  await caption.fill('@bo')
  await expect(screen.getByTestId('mention-suggestion')).toContainText('bob')
  await caption.press('Enter')
  await expect(caption).toHaveValue('bob ')
  // Enter picked the person: the photo still waits
  await expect(screen.getByTestId('composer-attachment')).toBeVisible()
  await caption.pressSequentially(`look ${stamp}`)
  await screen.getByTestId('composer-send').click()

  // Sent as a real mention: m.mentions and a link to the person
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 30_000 })
    .toMatchObject({
      msgtype: 'm.image',
      body: `bob look ${stamp}`,
      'm.mentions': { user_ids: ['@bob:localhost'] },
      formatted_body: expect.stringContaining(
        'https://matrix.to/#/%40bob%3Alocalhost'
      ) as string
    })

  // Drawn as a link to the person, as in a text message
  await expect(
    screen
      .getByTestId('message')
      .filter({ hasText: `look ${stamp}` })
      .getByRole('link', { name: 'bob' })
      .first()
  ).toHaveAttribute('href', /matrix\.to/)
})

test('the user edits the caption of their photo from the message menu', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const before = `Old caption ${stamp}`
  const after = `New caption ${stamp}`
  await createRoom(`Caption edit ${stamp}`, 'Show me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Caption edit ${stamp}`)

  await screen.getByTestId('composer-input').fill(before)
  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await screen.getByTestId('composer-send').click()
  const mine = screen.getByTestId('message').filter({ hasText: before })
  await expect(mine).toHaveCount(1, { timeout: 30_000 })

  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-edit').click()
  await expect(screen.getByTestId('composer-input')).toHaveText(before)
  await screen.getByTestId('composer-input').fill(after)
  await screen.getByTestId('composer-send').click()

  const edited = screen.getByTestId('message').filter({ hasText: after })
  await expect(edited).toContainText('(edited)')
  await expect(edited.getByTestId('image-preview')).toBeVisible()
  await expect(screen.getByTestId('timeline')).not.toContainText(before)
})

test('a long caption grows on several lines, and Enter sends it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Caption lines ${stamp}`, 'Show me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Caption lines ${stamp}`)

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  const caption = screen.getByTestId('composer-input')
  await caption.pressSequentially(`First line ${stamp}`)
  const oneLine = (await caption.boundingBox())?.height ?? 0
  // Shift+Enter goes to a new line: the field grows, the whole text shows
  await caption.press('Shift+Enter')
  await caption.pressSequentially('Second line')
  await expect
    .poll(async () => (await caption.boundingBox())?.height ?? 0)
    .toBeGreaterThan(oneLine)
  await expect(screen.getByTestId('composer-attachment')).toBeVisible()

  // Enter sends, as in the composer
  await caption.press('Enter')
  await expect(screen.getByTestId('composer-attachment')).toHaveCount(0)
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 30_000 })
    .toMatchObject({
      msgtype: 'm.image',
      body: `First line ${stamp}\nSecond line`
    })
})

test('an SVG shows as an image drawn from a PNG, its script never runs', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Svg file ${stamp}`, 'Show me')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Svg file ${stamp}`)

  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/script.svg', import.meta.url).pathname)
  await screen.getByTestId('composer-send').click()

  const preview = screen.getByTestId('image-preview')
  await expect(preview).toBeVisible({ timeout: 30_000 })
  // Drawn from a PNG: the script of the SVG never runs
  await expect(screen.getByTestId('timeline')).not.toContainText('pwned')
  expect(await browser.evaluate(() => document.title)).not.toBe('pwned')
})
