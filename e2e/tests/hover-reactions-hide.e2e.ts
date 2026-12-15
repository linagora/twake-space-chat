// Feedback 2026-11-18: the quick reactions of the hover stayed on screen when
// the pointer left the message, and two bars showed at once. One bar at a
// time, gone with the pointer; it stays only while the « … » menu is open
// (D489). Written, not run: the suite runs at night (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the quick reactions show on one message at a time and go with the pointer, also after a reaction from the picker', async ({
  app,
  browser,
  screen
}) => {
  const name = `Hover bars ${String(Date.now())}`
  await createRoom(name, 'First message')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('composer-input').fill('Second message')
  await screen.getByTestId('composer-send').click()
  const messages = screen.getByTestId('message-hover')
  await expect(messages).toHaveCount(2, { timeout: 30_000 })

  // Hidden, the bar is at opacity 0: « visible » is what the eye sees
  const bars = screen.getByTestId('message-hover-reactions')
  const shown = async (): Promise<number> => {
    let count = 0
    for (let at = 0; at < (await bars.count()); at += 1) {
      const opacity = await bars
        .nth(at)
        .evaluate(bar => getComputedStyle(bar.parentElement!).opacity)
      if (opacity === '1') count += 1
    }
    return count
  }

  await messages.nth(0).hover()
  await expect.poll(shown).toBe(1)
  await messages.nth(1).hover()
  await expect.poll(shown).toBe(1)

  // A reaction from the whole picker, opened with the mouse
  await screen.getByTestId('hover-more-reactions').last().click()
  // The picker and the bar share the label « React with … »: scope to the grid
  await screen.getByTestId('emoji-picker').getByTestId('emoji').first().click()
  await screen.getByTestId('composer-input').hover()
  await expect.poll(shown).toBe(0)
})
