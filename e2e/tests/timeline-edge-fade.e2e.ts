// The messages fade out softly at the bottom edge instead of ending on a hard
// edge, while more lies below (16 px above the composer, the last 40 px of the
// page while the composer floats); at the very bottom only the fade under the
// header remains (Swann's mockup, 2026-12-11): the mask ends opaque there, and
// ends transparent once scrolled up.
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

test('messages fade out above the composer when scrolled up, and not at the bottom', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Edge fade ${stamp}`
  const roomId = await createRoom(name, 'Top of the room')
  for (let index = 0; index < MESSAGES; index += 1) {
    await aliceSays(roomId, `Line ${String(index)} ${stamp}`)
  }
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toContainText(
    `Line 39 ${stamp}`,
    { timeout: 30_000 }
  )

  // At the very bottom: no fade at the bottom edge, the mask ends opaque
  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = timeline.scrollHeight
  })
  await expect
    .poll(
      async () =>
        endsTransparent(await cssOf({ browser }, TIMELINE, 'mask-image')),
      { timeout: 10_000 }
    )
    .toBe(false)

  // Scrolled up: the bottom edge fades to transparent
  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = 0
  })
  await expect
    .poll(
      async () =>
        endsTransparent(await cssOf({ browser }, TIMELINE, 'mask-image')),
      { timeout: 10_000 }
    )
    .toBe(true)
})

/** Whether the last colour stop of a computed mask is transparent. */
function endsTransparent(mask: string): boolean {
  return /(transparent|rgba\(0, 0, 0, 0\))\)$/.test(mask.trim())
}
