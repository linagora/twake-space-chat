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

test('the text typed before attaching a photo becomes its caption, in one message', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const typed = `Our new office ${stamp}`
  const roomId = await createRoom(`Caption draft ${stamp}`, 'Show me')
  await signIn(fixtures)
  await openRoom(fixtures, `Caption draft ${stamp}`)

  await screen.getByTestId('composer-input').fill(typed)
  await screen.getByTestId('composer-file').setInputFiles(PHOTO)

  // The caption starts from what was typed
  await expect(
    screen.getByTestId('attachment-dialog').getByTestId('composer-input')
  ).toHaveValue(typed)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()

  // One message: the image with that text; the composer is empty again
  await expect(
    screen.getByTestId('image-preview').getByRole('img')
  ).toBeVisible({ timeout: 30_000 })
  await expect(
    screen.getByTestId('message').filter({ hasText: typed })
  ).toHaveCount(1)
  await expect(screen.getByTestId('composer-input')).toHaveText('')
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 15_000 })
    .toMatchObject({ msgtype: 'm.image', body: typed, filename: 'photo.png' })
})

test('a user mentions someone in the caption of a photo', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Caption mention ${stamp}`, 'Show me')
  await signIn(fixtures)
  await openRoom(fixtures, `Caption mention ${stamp}`)

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  const caption = screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-input')
  await caption.fill('@bo')
  await expect(screen.getByTestId('mention-suggestion')).toContainText('bob')
  await caption.press('Enter')
  await expect(caption).toHaveValue('bob ')
  // Enter picked the person: the dialog is still there
  await expect(screen.getByTestId('attachment-dialog')).toBeVisible()
  await caption.pressSequentially(`look ${stamp}`)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()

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

test('a person picked in the draft before attaching a photo stays a mention in its caption', async fixtures => {
  // Report of 2026-11-10: the mention picked in the composer was lost once
  // the photo was added (plain text, no m.mentions)
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Caption draft mention ${stamp}`, 'Show me')
  await signIn(fixtures)
  await openRoom(fixtures, `Caption draft mention ${stamp}`)

  const input = screen.getByTestId('composer-input')
  await input.fill('@bo')
  await expect(screen.getByTestId('mention-suggestion')).toContainText('bob')
  await input.press('Enter')
  await expect(input).toHaveText('bob ')
  await input.pressSequentially(`look ${stamp}`)
  await screen.getByTestId('composer-file').setInputFiles(PHOTO)

  // The dialog starts from the draft, the person still marked
  const dialog = screen.getByTestId('attachment-dialog')
  await expect(dialog.getByTestId('composer-input')).toHaveText(
    `bob look ${stamp}`
  )
  await dialog.getByTestId('composer-send').click()

  // Sent as a real mention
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

  // Drawn as a mention pill in the caption of the bubble
  await expect(
    screen.getByTestId('message').filter({ hasText: `look ${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(() =>
      browser.evaluate(text => {
        const message = [
          ...document.querySelectorAll('[data-testid="message"]')
        ].find(each => each.textContent?.includes(text))
        return message?.querySelector('a[data-mention]')?.textContent ?? null
      }, `look ${stamp}`)
    )
    .toBe('bob')
})

test('the people after « @ » in a caption show whole over the dialog, and scroll', async fixtures => {
  // Report of 2026-11-09 (Bob): the dialog of a photo cut the list, which
  // did not scroll. Rule of the product owner: no menu or popup is cut by
  // the layout that shows it
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const name = `Caption list ${stamp}`
  const roomId = await createRoom(name, 'Show me')
  // bob and five more people: as many as the list offers, and « @room »
  const alice = await login('alice')
  for (let index = 0; index < 5; index += 1) {
    const { strangerId, stranger } = await registerStranger(
      `caplist${String(index)}_`
    )
    await inviteAs(alice, roomId, strangerId)
    await joinAs(stranger, roomId)
  }
  // A short window: the list is taller than the dialog above the caption
  await browser.setViewport({ width: 1280, height: 480 })
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  const dialog = screen.getByTestId('attachment-dialog')
  const caption = dialog.getByTestId('composer-input')
  await caption.fill('@')
  const options = screen.getByTestId('mention-suggestion')
  await expect(options).toHaveCount(7, { timeout: 30_000 })

  // Whole = inside the window, and what the eye meets near its four corners
  // (inside the round ones) and at its centre is the list: nothing clips or
  // covers it
  const listWhole = (): Promise<boolean> =>
    browser.evaluate(() => {
      const list = document.querySelector('[data-testid="mention-suggestions"]')
      if (!list) return false
      const box = list.getBoundingClientRect()
      const inWindow =
        box.top >= 0 &&
        box.left >= 0 &&
        box.bottom <= window.innerHeight &&
        box.right <= window.innerWidth
      const inset = 16
      const points = [
        [box.left + inset, box.top + inset],
        [box.right - inset, box.top + inset],
        [box.left + inset, box.bottom - inset],
        [box.right - inset, box.bottom - inset],
        [box.left + box.width / 2, box.top + box.height / 2]
      ] as const
      return (
        inWindow &&
        points.every(([x, y]) => {
          const hit = document.elementFromPoint(x, y)
          return hit !== null && list.contains(hit)
        })
      )
    })
  await expect.poll(listWhole).toBe(true)

  // Seven rows do not fit in this window: the list scrolls in its own box,
  // under the wheel
  const listScrolls = await browser.evaluate(() => {
    const list = document.querySelector('[data-testid="mention-suggestions"]')
    return list ? list.scrollHeight > list.clientHeight : false
  })
  expect(listScrolls).toBe(true)
  const box = await screen.getByTestId('mention-suggestions').boundingBox()
  if (!box) throw new Error('no box for the list')
  await browser.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await browser.mouse.wheel(0, 400)
  await expect
    .poll(() =>
      browser.evaluate(
        () =>
          document.querySelector('[data-testid="mention-suggestions"]')
            ?.scrollTop ?? 0
      )
    )
    .toBeGreaterThan(0)
  await expect.poll(listWhole).toBe(true)

  // The last person, scrolled into sight, is picked by a click: the dialog
  // stays, and the photo goes with a real mention (« @room » comes after)
  await options.nth(5).click()
  await expect(screen.getByTestId('mention-suggestions')).toHaveCount(0)
  await expect(dialog).toBeVisible()
  await caption.pressSequentially(`look ${stamp}`)
  await dialog.getByTestId('composer-send').click()
  await expect(dialog).toHaveCount(0)
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 30_000 })
    .toMatchObject({
      msgtype: 'm.image',
      'm.mentions': { user_ids: [expect.stringMatching(/^@/) as string] }
    })
})

test('the user edits the caption of their photo from the message menu', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const before = `Old caption ${stamp}`
  const after = `New caption ${stamp}`
  await createRoom(`Caption edit ${stamp}`, 'Show me')
  await signIn(fixtures)
  await openRoom(fixtures, `Caption edit ${stamp}`)

  await screen.getByTestId('composer-input').fill(before)
  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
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

test('a long caption grows on several lines, and Enter sends it', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Caption lines ${stamp}`, 'Show me')
  await signIn(fixtures)
  await openRoom(fixtures, `Caption lines ${stamp}`)

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  const caption = screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-input')
  await caption.pressSequentially(`First line ${stamp}`)
  const oneLine = (await caption.boundingBox())?.height ?? 0
  // Shift+Enter goes to a new line: the field grows, the whole text shows
  await caption.press('Shift+Enter')
  await caption.pressSequentially('Second line')
  await expect
    .poll(async () => (await caption.boundingBox())?.height ?? 0)
    .toBeGreaterThan(oneLine)
  await expect(screen.getByTestId('attachment-dialog')).toBeVisible()

  // Enter sends, as in the composer
  await caption.press('Enter')
  await expect(screen.getByTestId('attachment-dialog')).toHaveCount(0)
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 30_000 })
    .toMatchObject({
      msgtype: 'm.image',
      body: `First line ${stamp}\nSecond line`
    })
})

test('an SVG shows as an image drawn from a PNG, its script never runs', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Svg file ${stamp}`, 'Show me')
  await signIn(fixtures)
  await openRoom(fixtures, `Svg file ${stamp}`)

  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/script.svg', import.meta.url).pathname)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()

  const preview = screen.getByTestId('image-preview')
  await expect(preview).toBeVisible({ timeout: 30_000 })
  // Drawn from a PNG: the script of the SVG never runs
  await expect(screen.getByTestId('timeline')).not.toContainText('pwned')
  expect(await fixtures.browser.evaluate(() => document.title)).not.toBe(
    'pwned'
  )
})

test('the caption field of the dialog adds a file, sends with its button and closes with the X', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const caption = `Two photos ${stamp}`
  const roomId = await createRoom(`Caption field ${stamp}`, 'Show me')
  await signIn(fixtures)
  await openRoom(fixtures, `Caption field ${stamp}`)

  const dialog = screen.getByTestId('attachment-dialog')
  const field = dialog.getByTestId('composer-input')
  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await expect(field).toHaveAttribute('aria-label', 'Add caption')
  // No Cancel and no second Send button: the round field and the X remain
  await expect(dialog.getByRole('button', { name: 'Cancel' })).toHaveCount(0)

  // The X closes the dialog and sends nothing
  await dialog.getByRole('button', { name: 'Close' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(screen.getByTestId('image-preview')).toHaveCount(0)

  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await field.fill(caption)
  // The field's attachment icon adds a file to the dialog
  await dialog.getByTestId('composer-file').setInputFiles(PHOTO)
  await expect(dialog.getByTestId('attachment-image')).toHaveCount(2)
  await dialog.getByTestId('composer-send').click()

  await expect(dialog).toHaveCount(0)
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 30_000 })
    .toMatchObject({ msgtype: 'm.image', body: caption })
  await expect(screen.getByTestId('timeline')).toContainText(caption, {
    timeout: 30_000
  })
})

test('a file that is not a picture has a tile with its name and size, and the caption is centred', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Caption tiles ${stamp}`, 'Show me')
  await signIn(fixtures)
  await openRoom(fixtures, `Caption tiles ${stamp}`)

  await screen.getByTestId('composer-file').setInputFiles([PHOTO, NOTES])

  const dialog = screen.getByTestId('attachment-dialog')
  await expect(dialog).toContainText('2')
  await expect(dialog.getByTestId('attachment-image')).toHaveCount(1)
  const tile = dialog.getByTestId('attachment-file')
  await expect(tile).toHaveCount(1)
  await expect(tile).toContainText('notes.txt')
  await expect(tile).toContainText('22 bytes')

  // The placeholder is centred in the field
  const centre = await browser.evaluate(() => {
    const field = document.querySelector(
      '[data-testid="attachment-dialog"] [data-testid="composer-input"]'
    )
    if (!field) return null
    const placeholder = getComputedStyle(field, '::before')
    const box = field.getBoundingClientRect()
    return {
      top: Number.parseFloat(placeholder.top),
      bottom: Number.parseFloat(placeholder.bottom),
      height: box.height,
      display: placeholder.display,
      alignItems: placeholder.alignItems
    }
  })
  expect(centre).toMatchObject({ display: 'flex', alignItems: 'center' })
})
