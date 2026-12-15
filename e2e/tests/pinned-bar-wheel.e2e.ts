// The wheel over the banner of the pinned messages browses the pins
// (Clément, 2026-12-02): down, the next, up, the previous; the whole bar
// listens; it stops at both ends; the conversation does not move, the pane
// stays closed until a click (D853).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { alicePins, aliceSays, createRoom } from './rooms'

// The app ignores what comes within a minimum time after a step (about
// 250 ms, so that the inertia of a trackpad does not race through the pins;
// a notch at an end may count too). Notches sent back to back would be
// dropped at random: a clear pause comes before each one that must act.
const PAUSE_MS = 600
const pause = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, PAUSE_MS))

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the wheel over the pinned banner browses the pins, the stepper follows, a click still opens the pane', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Wheel pins ${stamp}`
  const roomId = await createRoom(name, `first ${stamp}`)
  const second = await aliceSays(roomId, `second ${stamp}`)
  const third = await aliceSays(roomId, `third ${stamp}`)
  const last = await aliceSays(roomId, `last ${stamp}`)
  const long = await aliceSays(
    roomId,
    `very long pin ${stamp} ${'long text '.repeat(60)}`
  )
  // Four pins; the banner shows the last pinned as 1/4,
  // the long one is 4/4
  await alicePins(roomId, [long, third, second, last])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const banner = screen.getByTestId('pinned-banner')
  const segments = banner.getByTestId('pinned-segment')
  await expect(banner).toContainText('1/4', { timeout: 30_000 })
  await expect(segments.nth(0)).toHaveAttribute('aria-current', 'true')
  const url = await browser.evaluate(() => location.href)

  // Over the list icon, at the right end of the bar, not over the button
  await screen.getByTestId('pinned-list').hover()
  await pause()
  await browser.mouse.wheel(0, 100)
  await expect(banner).toContainText('2/4')
  await expect(segments.nth(1)).toHaveAttribute('aria-current', 'true')
  // Browsing opens nothing and does not move the address
  await expect(screen.getByTestId('pinned-view-item')).toHaveCount(0)
  expect(await browser.evaluate(() => location.href)).toBe(url)

  // Over the button, a pause after the first gesture
  await banner.hover()
  await pause()
  await browser.mouse.wheel(0, 100)
  await expect(banner).toContainText('3/4')
  await expect(segments.nth(2)).toHaveAttribute('aria-current', 'true')

  // The very long pin: the stepper keeps its 3 px and the title does not
  // move sideways from one pin to the next
  const titleLeft = (): Promise<number> =>
    browser.evaluate(() => {
      const banner = document.querySelector('[data-testid="pinned-banner"]')
      const segment = banner?.querySelector('[data-testid="pinned-segment"]')
      const title = segment?.parentElement?.parentElement?.nextElementSibling
      return title?.getBoundingClientRect().left ?? -1
    })
  const before = await titleLeft()
  await pause()
  await browser.mouse.wheel(0, 100)
  await expect(banner).toContainText('4/4')
  await expect(segments.nth(3)).toHaveAttribute('aria-current', 'true')
  const width = (await segments.nth(3).boundingBox())?.width ?? 0
  expect(Math.abs(width - 3)).toBeLessThan(0.1)
  expect(Math.abs((await titleLeft()) - before)).toBeLessThan(0.1)

  // The end: no wrap-around. The notch is sent after a pause, so that it
  // would have acted; the pause after it leaves time for a wrap to show.
  await pause()
  await browser.mouse.wheel(0, 100)
  await pause()
  await expect(banner).toContainText('4/4')
  await expect(segments.nth(3)).toHaveAttribute('aria-current', 'true')

  // Up goes back
  await browser.mouse.wheel(0, -100)
  await expect(banner).toContainText('3/4')

  // The click keeps its behaviour: the pane of the pins
  await banner.click()
  await expect(screen.getByTestId('pinned-view-item')).toHaveCount(4, {
    timeout: 30_000
  })
})
