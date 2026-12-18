import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobMentionsAlice, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

type Offset = { dx: number; dy: number } | null

test('the count of the bell sits beside its icon, as the count of the Chat tab', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Bell badge ${stamp}`, `Hello ${stamp}`)
  await bobMentionsAlice(roomId, `alice, look ${stamp}`)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  const offsetOf = (testId: string): Promise<Offset> =>
    browser.evaluate((id: string) => {
      const button = document.querySelector(`[data-testid="${id}"]`)
      const svg = button?.querySelector('svg')
      if (!button || !svg) return null
      const box = button.getBoundingClientRect()
      const badge = [...document.querySelectorAll('[role="img"]')].find(
        each => {
          if (each.contains(svg) || each.tagName.toLowerCase() === 'svg')
            return false
          const rect = each.getBoundingClientRect()
          return (
            rect.width > 0 &&
            rect.left < box.right &&
            rect.right > box.left &&
            rect.top < box.bottom &&
            rect.bottom > box.top
          )
        }
      )
      if (!badge) return null
      const shapes = [...svg.querySelectorAll('path, circle, rect')]
        .map(shape => shape.getBoundingClientRect())
        .filter(rect => rect.width > 0)
      if (shapes.length === 0) return null
      const drawnRight = Math.max(...shapes.map(rect => rect.right))
      const drawnTop = Math.min(...shapes.map(rect => rect.top))
      const count = badge.getBoundingClientRect()
      return { dx: count.left - drawnRight, dy: count.top - drawnTop }
    }, testId)

  await expect
    .poll(() => offsetOf('nav-chat'), { timeout: 30_000 })
    .not.toBeNull()
  await expect
    .poll(() => offsetOf('nav-activity'), { timeout: 30_000 })
    .not.toBeNull()

  const chat = (await offsetOf('nav-chat')) as { dx: number; dy: number }
  const bell = (await offsetOf('nav-activity')) as { dx: number; dy: number }

  expect(Math.abs(bell.dx - chat.dx)).toBeLessThanOrEqual(1)
  expect(Math.abs(bell.dy - chat.dy)).toBeLessThanOrEqual(1)
})
