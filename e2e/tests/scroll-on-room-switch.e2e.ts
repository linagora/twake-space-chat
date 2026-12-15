// A room opens where the reader left it, else at its first unread (D83,
// updated): the position is kept in memory for the tab.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a room opens at its first unread message, then where the reader left it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Place A ${stamp}`, 'first')
  for (let index = 0; index < 20; index += 1)
    await bobSays(roomId, `line ${String(index)}\ntwo\nthree\nfour`)
  await createRoom(`Place B ${stamp}`, 'other room')
  await signIn({ app, browser, screen })

  // Never opened in this tab, with unread messages off screen: at the divider
  await openRoom({ screen }, `Place A ${stamp}`)
  const timeline = screen.getByTestId('timeline')
  await expect(timeline).toContainText('line 19')
  const dividerFromTop = (): Promise<number> =>
    browser.evaluate(() => {
      const list = document.querySelector('[data-testid="timeline"]')
      const divider = document.querySelector('[data-testid="new-messages"]')
      if (!list || !divider) throw new Error('no divider')
      return Math.round(
        divider.getBoundingClientRect().top - list.getBoundingClientRect().top
      )
    })
  await expect.poll(dividerFromTop, { timeout: 15_000 }).toBeLessThan(120)

  // Scrolled up to a message in the middle
  const middle = await browser.evaluate(() => {
    const list = document.querySelector('[data-testid="timeline"]')
    const items = [...document.querySelectorAll('[data-message]')]
    const target = items[Math.floor(items.length / 2)]
    if (!list || !target) throw new Error('no messages')
    target.scrollIntoView({ block: 'start' })
    return target.id
  })
  const topOffset = (id: string): Promise<number> =>
    browser.evaluate(messageId => {
      const list = document.querySelector('[data-testid="timeline"]')
      const element = document.getElementById(messageId)
      if (!list || !element) return Number.NaN
      return Math.round(
        element.getBoundingClientRect().top - list.getBoundingClientRect().top
      )
    }, id)
  const before = await topOffset(middle)

  // Another room, and back: the same message is at the same place
  await openRoom({ screen }, `Place B ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText('other room')
  await openRoom({ screen }, `Place A ${stamp}`)
  await expect(screen.getByTestId('timeline')).toContainText('line 19')
  await expect
    .poll(async () => Math.abs((await topOffset(middle)) - before), {
      timeout: 15_000
    })
    .toBeLessThan(8)
})
