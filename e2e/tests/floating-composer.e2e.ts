import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('at 1024 px the composer floats as a 24 px card, 16 px from the sides and the bottom, and the last message sent stays above it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Floating composer ${stamp}`
  await createRoom(name, `hello ${stamp}`)
  await browser.setViewport({ width: 1024, height: 800 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await expect(input).toBeVisible({ timeout: 30_000 })

  const geometry = await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')!
    const pane = timeline.parentElement!.getBoundingClientRect()
    const field = document.querySelector('[data-testid="composer-field"]')!
    const box = field.getBoundingClientRect()
    return {
      floats: timeline.parentElement!.hasAttribute('data-composer-floats'),
      radius: getComputedStyle(field).borderTopLeftRadius,
      shadow: getComputedStyle(field).boxShadow,
      border: getComputedStyle(field).borderTopWidth,
      left: box.left - pane.left,
      right: pane.right - box.right,
      bottom: pane.bottom - box.bottom
    }
  })
  expect(geometry.floats).toBe(true)
  expect(geometry.radius).toBe('24px')
  expect(geometry.shadow).toBe('none')
  expect(geometry.border).toBe('1px')
  expect(Math.abs(geometry.left - 16)).toBeLessThanOrEqual(2)
  expect(Math.abs(geometry.right - 16)).toBeLessThanOrEqual(2)
  expect(Math.abs(geometry.bottom - 16)).toBeLessThanOrEqual(2)

  await input.fill(`last ${stamp}`)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('timeline')).toContainText(`last ${stamp}`, {
    timeout: 30_000
  })
  await expect
    .poll(
      () =>
        browser.evaluate(() => {
          const last = [
            ...document.querySelectorAll(
              '[data-testid="timeline"] [data-message]'
            )
          ].at(-1)
          const field = document.querySelector('[data-testid="composer-field"]')
          if (!last || !field) return Number.NEGATIVE_INFINITY
          return (
            field.getBoundingClientRect().top -
            last.getBoundingClientRect().bottom
          )
        }),
      { timeout: 10_000 }
    )
    .toBeGreaterThanOrEqual(0)
  await browser.setViewport({ width: 1280, height: 720 })
})
