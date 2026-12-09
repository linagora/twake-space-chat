// The messages fade out softly over the last 16 px above the composer instead
// of ending on a hard edge, while more lies below; at the very bottom nothing
// is cut.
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

  // At the very bottom: nothing is cut
  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = timeline.scrollHeight
  })
  await expect
    .poll(() => cssOf(fixtures, TIMELINE, 'mask-image'), { timeout: 10_000 })
    .toBe('none')

  // Scrolled up: the last 16 px fade to transparent
  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = 0
  })
  await expect
    .poll(() => cssOf(fixtures, TIMELINE, 'mask-image'), { timeout: 10_000 })
    .toMatch(/linear-gradient\(.*transparent/)
})
