// The digit of an unread count sits in the middle of its badge (#1110): the
// row's line-height made the line box taller than the digit.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the digit of an unread count is centred in its badge, within 1 px', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Badge digit ${stamp}`
  // Never the name of alice in the text: it would count as a mention
  const roomId = await createRoom(name, `Morning ${stamp}`)
  await bobSays(roomId, `Second ${stamp}`)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  const badge = screen
    .getByTestId('room-row')
    .filter({ hasText: name })
    .getByTestId('unread-badge')
  await expect(badge).toHaveText('2', { timeout: 30_000 })

  // Real geometry of the page: the box of the digit (a range over its text)
  // against the box of the badge that draws the pill
  const offsets = await browser.evaluate((room: string) => {
    const badgeEl = [...document.querySelectorAll('[data-testid="room-row"]')]
      .find(row => row.textContent?.includes(room))
      ?.querySelector('[data-testid="unread-badge"]')
    if (!badgeEl) return null
    const pill = [badgeEl, ...badgeEl.querySelectorAll('*')].find(
      part => part.textContent === '2' && part.children.length === 0
    )
    if (!pill?.firstChild) return null
    const range = document.createRange()
    range.selectNodeContents(pill.firstChild)
    const digit = range.getBoundingClientRect()
    const box = pill.getBoundingClientRect()
    return {
      dx: digit.left + digit.width / 2 - (box.left + box.width / 2),
      dy: digit.top + digit.height / 2 - (box.top + box.height / 2)
    }
  }, name)

  expect(offsets).not.toBeNull()
  expect(Math.abs(offsets?.dx ?? 99)).toBeLessThanOrEqual(1)
  expect(Math.abs(offsets?.dy ?? 99)).toBeLessThanOrEqual(1)
})
