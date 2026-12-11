// The messages fade out softly at the bottom edge instead of ending on a hard
// edge, while more lies below (16 px above the composer, the last 40 px of the
// page while the composer floats); at the very bottom only the fade under the
// header remains (Swann's mockup, 2026-12-11): one transparent stop, not two.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { cssOf, openRoom, signIn } from './flows'
import { aliceSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const MESSAGES = 40
const TIMELINE = '[data-testid="timeline"]'

test('messages fade out above the composer when scrolled up, and not at the bottom', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Edge fade ${stamp}`
  const roomId = await createRoom(name, 'Top of the room')
  for (let index = 0; index < MESSAGES; index += 1) {
    await aliceSays(roomId, `Line ${String(index)} ${stamp}`)
  }
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('timeline')).toContainText(
    `Line 39 ${stamp}`,
    { timeout: 30_000 }
  )

  // At the very bottom: no fade at the bottom edge, one transparent stop (top)
  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = timeline.scrollHeight
  })
  await expect
    .poll(
      async () =>
        transparentStops(await cssOf(fixtures, TIMELINE, 'mask-image')),
      {
        timeout: 10_000
      }
    )
    .toBe(1)

  // Scrolled up: the bottom edge fades to transparent too
  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = 0
  })
  await expect
    .poll(
      async () =>
        transparentStops(await cssOf(fixtures, TIMELINE, 'mask-image')),
      {
        timeout: 10_000
      }
    )
    .toBe(2)
})

/** How many transparent colour stops a computed mask holds. */
function transparentStops(mask: string): number {
  return (mask.match(/transparent|rgba\(0, 0, 0, 0\)/g) ?? []).length
}
