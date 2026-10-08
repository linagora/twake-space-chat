import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { namelessRoomWithPicturedStranger } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** Whether the first `selector` holding `text` draws a picture in its avatar. */
async function showsPicture(
  { browser }: Parameters<Parameters<typeof test>[1]>[0],
  selector: string,
  text: string
): Promise<boolean> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const found = await browser.evaluate(
      ([sel, txt]) =>
        [...document.querySelectorAll(sel)].some(
          node =>
            node.textContent?.includes(txt) === true &&
            node.querySelector('.MuiAvatar-root img') !== null
        ),
      [selector, text] as const
    )
    if (found) return true
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
  return false
}

test('a conversation with one person shows their picture in the list and the header', async fixtures => {
  const { screen } = fixtures
  const name = await namelessRoomWithPicturedStranger()
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The picture the members and the messages show, not the initials
  expect(await showsPicture(fixtures, '[data-testid="room-row"]', name)).toBe(
    true
  )
  await screen.getByTestId('room-row').filter({ hasText: name }).click()
  expect(
    await showsPicture(fixtures, 'main [data-testid="pane-header"]', name)
  ).toBe(true)
})
