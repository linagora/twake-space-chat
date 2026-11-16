import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// D694 reversed (2026-11-16): no expand button; the field grows with the
// message up to 60% of the window, then scrolls.
test('the message field grows with the message up to 60% of the window, then scrolls', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  await createRoom(`Composer grow ${stamp}`, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, `Composer grow ${stamp}`)

  await expect(screen.getByTestId('composer-expand')).toHaveCount(0)

  const input = screen.getByTestId('composer-input')
  await input.fill('short')
  const one = (await input.boundingBox())!.height

  await input.fill(Array.from({ length: 5 }, (_, i) => `line ${i}`).join('\n'))
  const five = (await input.boundingBox())!.height
  expect(five).toBeGreaterThan(one)

  await input.fill(
    Array.from({ length: 200 }, (_, i) => `line ${i}`).join('\n')
  )
  const viewport = await browser.evaluate(() => window.innerHeight)
  const full = (await input.boundingBox())!.height
  expect(full).toBeGreaterThan(five)
  expect(full).toBeLessThanOrEqual(viewport * 0.62)
  expect(full).toBeGreaterThanOrEqual(viewport * 0.5)
  const overflows = await input.evaluate(
    (el: HTMLElement) => el.scrollHeight > el.clientHeight
  )
  expect(overflows).toBe(true)
})
