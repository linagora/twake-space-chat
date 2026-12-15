// A room opened from the quick switcher (Ctrl+K) is selected in the room list
// and scrolled into view, even when it sits far down the list.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const ROOMS_ABOVE = 30

/** Is the selected row inside the visible part of the list? */
async function selectedRowIsInView(
  { browser }: Pick<Fixtures, 'browser'>,
  name: string
): Promise<boolean> {
  return browser.evaluate(
    ([wanted]) => {
      const list = document.querySelector('[data-testid="room-list"]')
      const row = [
        ...document.querySelectorAll('[data-testid="room-row"]')
      ].find(
        candidate =>
          candidate.getAttribute('aria-current') === 'page' &&
          candidate.textContent.includes(wanted ?? '')
      )
      if (!list || !row) return false
      const box = list.getBoundingClientRect()
      const at = row.getBoundingClientRect()
      return at.top >= box.top - 1 && at.bottom <= box.bottom + 1
    },
    [name]
  )
}

test('a room opened from the quick switcher is selected and in view in the room list', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Far down ${stamp}`
  // The oldest room: the bottom of the list, under every other
  await createRoom(name, 'At the bottom')
  for (let index = 0; index < ROOMS_ABOVE; index += 1) {
    await createRoom(`Above ${String(index)} ${stamp}`, 'Above')
  }
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await browser.keyboard.press('Control+k')
  await screen.getByTestId('switcher-input').fill(name)
  await expect(
    screen.getByTestId('switcher-option').filter({ hasText: name })
  ).toBeVisible({ timeout: 10_000 })
  await browser.keyboard.press('Enter')

  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(() => selectedRowIsInView({ browser }, name), { timeout: 15_000 })
    .toBe(true)
})
