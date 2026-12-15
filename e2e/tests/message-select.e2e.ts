// Selection mode on messages: tick several (press, Space, Shift for a range),
// copy them, delete them in one go. Escape leaves the mode.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { aliceSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user pins and unpins several selected messages at once', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Select pin ${stamp}`
  const roomId = await createRoom(name, `Seed ${stamp}`)
  await aliceSays(roomId, `One ${stamp}`)
  await aliceSays(roomId, `Two ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = (text: string) =>
    screen.getByTestId('message').filter({ hasText: `${text} ${stamp}` })
  await expect(message('Two')).toBeVisible({ timeout: 30_000 })

  await message('One').getByTestId('message-hover').hover()
  await message('One').getByTestId('message-more').click()
  await screen.getByTestId('message-select').click()
  await message('Two').click()
  await expect(screen.getByTestId('bulk-pin')).toHaveText('Pin')
  await screen.getByTestId('bulk-pin').click()
  await expect(message('One').getByTestId('message-pin-mark')).toBeVisible()
  await expect(message('Two').getByTestId('message-pin-mark')).toBeVisible()

  // Both pinned: the same action unpins them
  await message('One').getByTestId('message-hover').hover()
  await message('One').getByTestId('message-more').click()
  await screen.getByTestId('message-select').click()
  await message('Two').click()
  await expect(screen.getByTestId('bulk-pin')).toHaveText('Unpin')
  await screen.getByTestId('bulk-pin').click()
  await expect(message('One').getByTestId('message-pin-mark')).toHaveCount(0)
  await expect(message('Two').getByTestId('message-pin-mark')).toHaveCount(0)
})

test('a user selects messages, copies two, then deletes them', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Select msgs ${stamp}`
  const roomId = await createRoom(name, `Seed ${stamp}`)
  await aliceSays(roomId, `One ${stamp}`)
  await aliceSays(roomId, `Two ${stamp}`)
  await aliceSays(roomId, `Three ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = (text: string) =>
    screen.getByTestId('message').filter({ hasText: `${text} ${stamp}` })
  await expect(message('Three')).toBeVisible({ timeout: 30_000 })

  // The menu of a message starts the mode with that message ticked
  await message('One').getByTestId('message-hover').hover()
  await message('One').getByTestId('message-more').click()
  await screen.getByTestId('message-select').click()
  await expect(screen.getByTestId('message-selection-count')).toHaveText(
    '1 message selected'
  )
  await expect(message('One')).toHaveAttribute('aria-checked', 'true')
  // The selection is shown in the header of the room, in place of the room
  // (option A, 2026-12-15): no band above the messages, no title meanwhile
  const header = screen.getByTestId('pane-header')
  await expect(header.getByTestId('message-selection-bar')).toBeVisible()
  await expect(screen.getByTestId('message-selection-bar')).toHaveCount(1)
  await expect(header.getByTestId('pane-title-button')).toHaveCount(0)
  await expect(header.getByTestId('header-more')).toHaveCount(0)
  await expect(header.getByTestId('bulk-cancel')).toBeVisible()
  // No file ticked: no Download
  await expect(screen.getByTestId('bulk-download')).toHaveCount(0)

  // A press ticks another, Space on the focused one ticks it
  await message('Two').click()
  await expect(screen.getByTestId('message-selection-count')).toHaveText(
    '2 messages selected'
  )
  await message('Three').focus()
  await browser.keyboard.press('Space')
  await expect(message('Three')).toHaveAttribute('aria-checked', 'true')
  await browser.keyboard.press('Space')
  await expect(message('Three')).toHaveAttribute('aria-checked', 'false')
  await expectNoAxeViolations(browser)

  // Copy, then the mode ends
  await screen.getByTestId('bulk-copy').click()
  await expect(screen.getByTestId('message-notice')).toContainText(
    /Messages copied|refused to copy/
  )

  // Escape leaves the mode, nothing is done
  await message('One').getByTestId('message-hover').hover()
  await message('One').getByTestId('message-more').click()
  await screen.getByTestId('message-select').click()
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('message-selection-bar')).toHaveCount(0)
  // The room is back in the header
  await expect(
    screen.getByTestId('pane-header').getByTestId('pane-title-button')
  ).toBeVisible()
  await expect(message('One')).toBeVisible()

  // Shift ticks the range from the first to the last; delete the three
  await message('One').getByTestId('message-hover').hover()
  await message('One').getByTestId('message-more').click()
  await screen.getByTestId('message-select').click()
  await message('Three').click({ modifiers: ['Shift'] })
  await expect(screen.getByTestId('message-selection-count')).toHaveText(
    '3 messages selected'
  )
  await screen.getByTestId('bulk-delete').click()
  await screen.getByTestId('confirm').click()
  await expect(message('One')).toHaveCount(0, { timeout: 30_000 })
  await expect(message('Two')).toHaveCount(0)
  await expect(message('Three')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toBeVisible()
})

const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname

test('with a file ticked the bar says « 1 file », downloads it, and forwards (D183)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Select files ${stamp}`
  await createRoom(name, `Seed ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await screen.getByTestId('composer-send').click()
  const message = screen.getByTestId('message').filter({
    has: screen.getByTestId('image-preview')
  })
  await expect(message.getByRole('img').first()).toBeVisible({
    timeout: 30_000
  })

  await message.getByTestId('message-bubble').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-select').click()
  await expect(screen.getByTestId('message-selection-count')).toHaveText(
    '1 file'
  )
  await expect(
    screen.getByTestId('pane-header').getByTestId('bulk-forward')
  ).toBeEnabled()
  await expectNoAxeViolations(browser)

  // Download saves the file: a link with its name is clicked
  await browser.evaluate(() => {
    const seen: string[] = []
    Object.assign(window, { seenDownloads: seen })
    // The link is never in the page: its click is the only trace
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) seen.push(this.download)
      click.call(this)
    }
  })
  await screen.getByTestId('bulk-download').click()
  await expect
    .poll(() =>
      browser.evaluate(
        () => (window as unknown as { seenDownloads: string[] }).seenDownloads
      )
    )
    .toEqual(['photo.png'])
  // The mode ends
  await expect(screen.getByTestId('message-selection-bar')).toHaveCount(0)
})

test('a press on a ticked message unticks it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Untick ${stamp}`
  const roomId = await createRoom(name, `Seed ${stamp}`)
  await aliceSays(roomId, `One ${stamp}`)
  await aliceSays(roomId, `Two ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = (text: string) =>
    screen.getByTestId('message').filter({ hasText: `${text} ${stamp}` })
  await expect(message('Two')).toBeVisible({ timeout: 30_000 })

  await message('One').getByTestId('message-hover').hover()
  await message('One').getByTestId('message-more').click()
  await screen.getByTestId('message-select').click()
  await message('Two').click()
  await expect(message('Two')).toHaveAttribute('aria-checked', 'true')
  await message('Two').click()
  await expect(message('Two')).toHaveAttribute('aria-checked', 'false')
  await message('One').click()
  await expect(message('One')).toHaveAttribute('aria-checked', 'false')
})
