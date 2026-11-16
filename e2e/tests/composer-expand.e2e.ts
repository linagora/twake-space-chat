import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// #1155: the field stops at 8 rows; the expand button gives it about 60% of
// the window, a second click gives the cap back, and sending collapses it.
test('the expand button makes the composer taller, and sending collapses it', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Composer expand ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Composer expand ${stamp}`)

  const input = screen.getByTestId('composer-input')
  const longText = Array.from({ length: 40 }, (_, i) => `line ${i}`).join('\n')
  await input.fill(longText)
  const capped = (await input.boundingBox())!.height

  const expand = screen.getByTestId('composer-expand')
  await expect(expand).toHaveAttribute('aria-pressed', 'false')
  await expand.click()
  await expect(expand).toHaveAttribute('aria-pressed', 'true')
  const viewport = await browser.evaluate(() => window.innerHeight)
  const expanded = (await input.boundingBox())!.height
  expect(expanded).toBeGreaterThan(capped)
  expect(expanded).toBeLessThanOrEqual(viewport * 0.62)
  expect(expanded).toBeGreaterThanOrEqual(viewport * 0.4)

  await expand.click()
  await expect(expand).toHaveAttribute('aria-pressed', 'false')
  expect((await input.boundingBox())!.height).toBeCloseTo(capped, 0)

  // Keyboard only: Enter on the focused button toggles it
  await expand.focus()
  await browser.keyboard.press('Enter')
  await expect(expand).toHaveAttribute('aria-pressed', 'true')

  await input.click()
  await screen.getByTestId('composer-send').click()
  await expect(expand).toHaveAttribute('aria-pressed', 'false')
})
