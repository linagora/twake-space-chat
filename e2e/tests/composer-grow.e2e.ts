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
test('the message field grows with the message up to 60% of the window, then scrolls', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Composer grow ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Composer grow ${stamp}`)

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

// The 60dvh cap is also bounded by the container: in the floating window of a
// thread, a long message must leave Send in the window and the thread list at
// least 120 px, the field scrolling instead.
for (const height of [900, 700]) {
  test(`a long message in a thread window keeps Send visible and the list usable, ${String(height)} px high`, async ({
    app,
    browser,
    screen
  }) => {
    await browser.setViewport({ width: 1280, height })
    const stamp = String(Date.now())
    const room = `Composer grow thread ${stamp}`
    await createRoom(room, `Grow root ${stamp}`, [`Grow reply ${stamp}`])
    await signIn({ app, browser, screen })
    await openRoom({ screen }, room)
    await screen
      .getByTestId('timeline')
      .first()
      .getByTestId('thread-card')
      .click({ timeout: 30_000 })
    const panel = screen.getByTestId('thread-panel')
    await expect(panel).toContainText(`Grow reply ${stamp}`, {
      timeout: 30_000
    })

    const input = panel.getByTestId('composer-input')
    await input.fill(
      Array.from({ length: 200 }, (_, i) => `line ${String(i)}`).join('\n')
    )

    const send = panel.getByTestId('composer-send')
    const inWindow = await panel.evaluate((win: HTMLElement) => {
      const w = win.getBoundingClientRect()
      const s = win
        .querySelector('[data-testid="composer-send"]')!
        .getBoundingClientRect()
      return s.top >= w.top && s.bottom <= w.bottom && s.height > 0
    })
    expect(inWindow).toBe(true)
    await expect(send).toBeVisible()

    const list = (await panel.getByTestId('timeline').boundingBox())!.height
    expect(list).toBeGreaterThanOrEqual(120)

    const scrolls = await input.evaluate(
      (el: HTMLElement) => el.scrollHeight > el.clientHeight
    )
    expect(scrolls).toBe(true)
    await browser.setViewport({ width: 1280, height: 720 })
  })
}
