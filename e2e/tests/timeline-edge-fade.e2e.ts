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

function endsTransparent(mask: string): boolean {
  return /(transparent|rgba\(0, 0, 0, 0\))\)$/.test(mask.trim())
}
