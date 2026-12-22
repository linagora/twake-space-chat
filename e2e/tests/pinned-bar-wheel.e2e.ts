import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { alicePins, aliceSays, createRoom } from './rooms'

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
  await alicePins(roomId, [long, third, second, last])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const banner = screen.getByTestId('pinned-banner')
  const segments = banner.getByTestId('pinned-segment')
  await expect(banner).toContainText('1/4', { timeout: 30_000 })
  await expect(segments.nth(0)).toHaveAttribute('aria-current', 'true')
  const url = await browser.evaluate(() => location.href)

  await screen.getByTestId('pinned-list').hover()
  await pause()
  await browser.mouse.wheel(0, 100)
  await expect(banner).toContainText('2/4')
  await expect(segments.nth(1)).toHaveAttribute('aria-current', 'true')
  await expect(screen.getByTestId('pinned-view-item')).toHaveCount(0)
  expect(await browser.evaluate(() => location.href)).toBe(url)

  await banner.hover()
  await pause()
  await browser.mouse.wheel(0, 100)
  await expect(banner).toContainText('3/4')
  await expect(segments.nth(2)).toHaveAttribute('aria-current', 'true')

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

  await pause()
  await browser.mouse.wheel(0, 100)
  await pause()
  await expect(banner).toContainText('4/4')
  await expect(segments.nth(3)).toHaveAttribute('aria-current', 'true')

  await browser.mouse.wheel(0, -100)
  await expect(banner).toContainText('3/4')

  await banner.click()
  await expect(screen.getByTestId('pinned-view-item')).toHaveCount(4, {
    timeout: 30_000
  })
})
