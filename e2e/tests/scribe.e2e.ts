import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { unfoldFormats } from './composerTools'
import { openRoom, openRoomEdit, showRoomInfo, signIn } from './flows'
import { bobSendsTwoPictures } from './pictures'
import {
  aliceMarksDirectWithBob,
  createEncryptedChannel,
  createRoom,
  readRoomState,
  registerStranger
} from './rooms'
import { routeTwakeServices } from './twakeServices'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user corrects their message with the Scribe of Twake Assistant', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser)

  const name = `Scribe ${String(Date.now())}`
  await createRoom(name, 'Who comes tomorrow?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const input = screen.getByTestId('composer-input')
  await input.fill('helo every one')
  // The Scribe is an icon beside « + »; its options unfold in the row under
  // the text, and the formats, if unfolded, fold: one at a time
  await unfoldFormats(screen)
  const height = async (): Promise<number> =>
    (await screen.getByTestId('composer-field').boundingBox())!.height
  const withFormats = await height()
  await screen.getByTestId('scribe-toggle').click()
  // The composer keeps its height and the page does not jump
  expect(await height()).toBe(withFormats)
  expect(
    await browser.evaluate(
      () =>
        document
          .querySelector('[data-testid="scribe"]')
          ?.getBoundingClientRect().height
    )
  ).toBeLessThan(40)
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()
  // « Aa » unfolds the formats again and folds the Scribe
  await screen.getByTestId('composer-formatting-toggle').click()
  await expect(screen.getByTestId('composer-formatting')).toBeVisible()
  await expect(screen.getByTestId('scribe')).toBeHidden()
  await screen.getByTestId('scribe-toggle').click()
  // Signed in to the Twake SSO with the page (D64): the text is rewritten
  // at once, without a dialog
  await screen.getByTestId('scribe-correct-grammar').click()
  await expect(input).toHaveText('Hello everyone.')
  // The stack took the ID token of the SSO in exchange for its own
  expect(services.exchanged).toContain('"exchange_type":"app"')
  expect(services.asked).toContain('helo every one')
  expect(services.asked).toContain('Correct the grammar')
})

test('on a phone the composer has no formatting bar and the Scribe is an icon', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  const name = `Scribe phone ${String(Date.now())}`
  await createRoom(name, 'Who comes tomorrow?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await browser.setViewport({ width: 390, height: 800 })

  await expect(screen.getByTestId('composer-formatting')).toBeHidden()
  const toggle = screen.getByTestId('scribe-toggle')
  await expect(toggle).toHaveText('')
  await expect(screen.getByTestId('scribe-correct-grammar')).toHaveCount(0)

  await screen.getByTestId('composer-input').fill('helo every one')
  await toggle.click()
  await screen.getByTestId('scribe-correct-grammar').click()
  await expect(screen.getByTestId('composer-input')).toHaveText(
    'Hello everyone.'
  )
})

test('no Scribe in a private encrypted conversation', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  const name = `Scribe private ${String(Date.now())}`
  const roomId = await createRoom(name, 'Just between us', [], {
    encrypted: true
  })
  await aliceMarksDirectWithBob(roomId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-input').fill('helo')
  await expect(screen.getByTestId('composer-formatting-toggle')).toBeVisible()
  await expect(screen.getByTestId('scribe-toggle')).toHaveCount(0)
})

test('no Scribe in an encrypted channel until its owner turns it on', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  const name = `Scribe channel ${String(Date.now())}`
  const carol = await registerStranger()
  const roomId = await createEncryptedChannel(name, {
    userId: carol.strangerId,
    token: carol.stranger
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // Off: the draft stays under the encryption
  await screen.getByTestId('composer-input').fill('helo')
  await expect(screen.getByTestId('composer-formatting-toggle')).toBeVisible()
  await expect(screen.getByTestId('scribe-toggle')).toHaveCount(0)

  // The owner turns it on in the info of the channel
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })
  const scribe = screen.getByTestId('channel-scribe')
  await expect(scribe).not.toBeChecked()
  await scribe.click()
  await expect(scribe).toBeChecked()
  await expect
    .poll(() => readRoomState(roomId, 'app.twake.chat.scribe', ''))
    .toEqual({ enabled: true })
  await expect(screen.getByTestId('edit-room')).toContainText(
    'leaves the end-to-end encryption'
  )
  await expectNoAxeViolations(browser)
  await screen.getByTestId('edit-room-back').click()
  await screen.getByTestId('info-back').click()

  // On: the chip is there, and the options say where the text goes
  await screen.getByTestId('composer-input').fill('helo')
  await screen.getByTestId('scribe-toggle').click()
  await expect(screen.getByTestId('scribe')).toContainText(
    'Sent outside the encryption to'
  )
})

test('a reader translates a message of someone else with the Scribe, then reads the original again', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser)
  const name = `Scribe translate ${String(Date.now())}`
  // Bob wrote it: a message of someone else for alice
  await createRoom(name, 'Who comes tomorrow?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const messages = screen.getByTestId('message')
  await expect(messages.filter({ hasText: 'Who comes tomorrow?' })).toBeVisible(
    { timeout: 30_000 }
  )
  // The one message of the room: the translation replaces its text
  await expect(messages).toHaveCount(1)
  const bubble = messages.first()
  // A right click opens the menu of the message at the pointer (D234)
  await bubble.getByTestId('message-hover').click({ button: 'right' })
  await screen.getByTestId('message-ai').click()
  await screen.getByRole('menuitem', { name: 'Translate with Scribe' }).click()
  await screen.getByRole('menuitem', { name: 'Russian' }).click()

  // The answer of the AI of the stack, in place of the text
  await expect(bubble).toContainText('Hello everyone.')
  await expect(bubble).not.toContainText('Who comes tomorrow?')
  expect(services.asked).toContain('Who comes tomorrow?')
  expect(services.asked).toContain('Translate the text to Russian')
  // No line under the text any more (Clément, 2026-11-26)
  await expect(bubble).not.toContainText('Translated by Scribe')
  // Upright, as any message
  expect(
    await browser.evaluate(() => {
      const label = [
        ...document.querySelectorAll('[data-testid="message"] *')
      ].find(node => node.textContent === 'Hello everyone.')
      if (!label) return 'no translation'
      for (let node = label; node; node = node.parentElement ?? undefined) {
        if (getComputedStyle(node).fontStyle === 'italic') return 'italic'
        if (node.getAttribute('data-testid') === 'message') break
      }
      return 'upright'
    })
  ).toBe('upright')

  // Its mark: the icon of the Scribe and « Original », one button named
  // « Translated by Scribe · Show original » (Clément, 2026-11-26)
  const mark = bubble.getByRole('button', {
    name: 'Translated by Scribe · Show original'
  })
  await expect(mark).toHaveCount(1)
  await expect(mark).toBeVisible()
  await expect(mark).toHaveText('Original')
  await expect(bubble.getByTestId('message-show-original')).toHaveCount(1)
  // On the line of the time, just before it, under the translation
  expect(
    await browser.evaluate(() => {
      const bubble = document.querySelector('[data-testid="message"]')
      const mark = bubble?.querySelector(
        '[data-testid="message-show-original"]'
      )
      if (!bubble || !mark) return 'no mark'
      if (!mark.querySelector('svg')) return 'no icon'
      const walker = document.createTreeWalker(bubble, NodeFilter.SHOW_TEXT)
      let time: Node | null = null
      let translation: Node | null = null
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent ?? ''
        if (/^\d{1,2}:\d{2}/.test(text)) time = node
        if (text === 'Hello everyone.') translation = node
      }
      if (!time || !translation) return 'no time or no translation'
      const boxOf = (node: Node): DOMRect => {
        const range = document.createRange()
        range.selectNodeContents(node)
        return range.getBoundingClientRect()
      }
      const [at, timeAt, textAt] = [
        boxOf(mark),
        boxOf(time),
        boxOf(translation)
      ]
      if (at.top < textAt.bottom) return 'not under the translation'
      if (at.bottom <= timeAt.top || at.top >= timeAt.bottom)
        return 'not on the line of the time'
      if (at.right > timeAt.left) return 'not before the time'
      return 'before the time'
    })
  ).toBe('before the time')
  // Its tooltip names the Scribe and says what the click does
  await mark.hover()
  const tooltip = screen.getByRole('tooltip')
  await expect(tooltip).toBeVisible({ timeout: 5_000 })
  await expect(tooltip).toHaveText('Translated by Scribe · Show original')
  // Away, then by the keyboard: the same tip on focus
  await screen.getByTestId('composer-input').hover()
  await expect(tooltip).toHaveCount(0)
  await browser.keyboard.press('Tab')
  await mark.focus()
  await expect(tooltip).toBeVisible({ timeout: 5_000 })
  await expect(tooltip).toHaveText('Translated by Scribe · Show original')
  await browser.keyboard.press('Escape')
  await expect(tooltip).toHaveCount(0)

  await mark.click()
  await expect(bubble).toContainText('Who comes tomorrow?')
  await expect(bubble).not.toContainText('Hello everyone.')
  await expect(
    bubble.getByRole('button', { name: 'Translated by Scribe · Show original' })
  ).toHaveCount(0)

  // « Translate » in the same place brings the same translation back,
  // without asking the Scribe again, and « Original » with it
  services.asked = ''
  const again = bubble.getByRole('button', {
    name: 'Translate · Show translation by Scribe'
  })
  await expect(again).toBeVisible()
  await expect(again).toHaveText('Translate')
  await expect(bubble.getByTestId('message-show-translation')).toHaveCount(1)
  // By the keyboard
  await again.focus()
  await browser.keyboard.press('Enter')
  await expect(bubble).toContainText('Hello everyone.')
  await expect(bubble).not.toContainText('Who comes tomorrow?')
  await expect(bubble.getByTestId('message-show-translation')).toHaveCount(0)
  await mark.click()
  await expect(bubble).toContainText('Who comes tomorrow?')
  await expect(again).toBeVisible()
  expect(services.asked).toBe('')
  // Local only: nothing went to the room
  await expect(messages).toHaveCount(1)
})

test('a reader translates a message of someone else into one of the languages added to the Scribe (D718)', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser)
  const name = `Scribe languages ${String(Date.now())}`
  await createRoom(name, 'Who comes tomorrow?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const messages = screen.getByTestId('message')
  await expect(messages.filter({ hasText: 'Who comes tomorrow?' })).toBeVisible(
    { timeout: 30_000 }
  )
  // The one message of the room: the translation replaces its text
  await expect(messages).toHaveCount(1)
  const bubble = messages.first()
  await bubble.getByTestId('message-hover').click({ button: 'right' })
  await screen.getByTestId('message-ai').click()
  await screen.getByRole('menuitem', { name: 'Translate with Scribe' }).click()
  // The eight languages of the catalogue, the four added after the others
  for (const language of [
    'French',
    'English',
    'Russian',
    'Vietnamese',
    'German',
    'Spanish',
    'Italian',
    'Mongolian'
  ])
    await expect(
      screen.getByRole('menuitem', { name: language, exact: true })
    ).toBeVisible()
  await screen.getByRole('menuitem', { name: 'Mongolian' }).click()

  // Translated: its mark back to the original is there
  await expect(
    bubble.getByRole('button', { name: 'Translated by Scribe · Show original' })
  ).toBeVisible()
  expect(services.asked).toContain('Translate the text to Mongolian')
})

test('the menu of a message has one AI item, which opens a submenu holding Translate with Scribe', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser)
  const name = `Scribe section ${String(Date.now())}`
  await createRoom(name, 'Who comes tomorrow?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const messages = screen.getByTestId('message')
  await expect(messages.filter({ hasText: 'Who comes tomorrow?' })).toBeVisible(
    { timeout: 30_000 }
  )
  await messages.first().getByTestId('message-hover').click({
    button: 'right'
  })

  // One « AI » item (Clément, 2026-12-09), no Translate at the first level
  const ai = screen.getByRole('menuitem', { name: 'AI' })
  await expect(ai).toBeVisible()
  await expect(screen.getByTestId('message-translate')).toHaveCount(0)
  await expect(screen.getByRole('separator', { name: 'AI' })).toHaveCount(0)

  // It opens a submenu that holds Translate, which opens the languages
  await ai.click()
  const translate = screen.getByRole('menuitem', {
    name: 'Translate with Scribe'
  })
  await expect(translate).toBeVisible()
  await translate.click()
  await expect(screen.getByTestId('message-translate-french')).toBeVisible()
})

test('a reader translates the caption of photos sent together, from a right click on the first photo', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser)
  const name = `Scribe album ${String(Date.now())}`
  const caption = 'Who comes to the sea tomorrow?'
  const roomId = await createRoom(name, 'Holiday pictures')
  await bobSendsTwoPictures(roomId, caption)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const album = screen.getByTestId('image-album')
  const tiles = album.getByTestId('album-tile')
  await expect(tiles).toHaveCount(2, { timeout: 30_000 })
  await expect(album).toContainText(caption)
  // The caption goes with the last photo (D89): the first offers it too
  await tiles.first().getByTestId('image-preview').click({ button: 'right' })
  await screen.getByTestId('message-ai').click()
  await screen.getByRole('menuitem', { name: 'Translate with Scribe' }).click()
  await screen.getByRole('menuitem', { name: 'Russian' }).click()

  // The answer of the AI of the stack, in place of the caption, photos kept
  await expect(album).toContainText('Hello everyone.')
  await expect(album).not.toContainText(caption)
  await expect(tiles).toHaveCount(2)
  // The text alone: neither a photo nor its name
  expect(services.asked).toContain(caption)
  expect(services.asked).toContain('Translate the text to Russian')
  expect(services.asked).not.toContain('.png')
  expect(services.asked).not.toContain('image')

  // « Original » and « Translate », without asking again (D826, D832)
  services.asked = ''
  const mark = album.getByRole('button', {
    name: 'Translated by Scribe · Show original'
  })
  await expect(mark).toHaveCount(1)
  await mark.click()
  await expect(album).toContainText(caption)
  await expect(album).not.toContainText('Hello everyone.')
  await album
    .getByRole('button', { name: 'Translate · Show translation by Scribe' })
    .click()
  await expect(album).toContainText('Hello everyone.')
  await expect(album).not.toContainText(caption)
  expect(services.asked).toBe('')
})
