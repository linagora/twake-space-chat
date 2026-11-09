// The count of the bell at the top of the room list sits beside its icon,
// as the count of the Chat tab of the bottom bar does, never over the bell
// (Clément, 2026-11-09).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { bobMentionsAlice, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

type Offset = { dx: number; dy: number } | null

test('the count of the bell sits beside its icon, as the count of the Chat tab', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  // Unread for the Chat tab, a mention for the bell
  const roomId = await createRoom(`Bell badge ${stamp}`, `Hello ${stamp}`)
  await bobMentionsAlice(roomId, `alice, look ${stamp}`)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // Where the count stands from the icon of a button: its left edge from the
  // right edge of the icon, its top from the top of the icon. The count is
  // the picture (role img) drawn on the box of the button. The icon is what
  // the eye sees: the drawing inside the svg, not its box (the bell, viewBox
  // 14x16, leaves 2 px blank each side of a 20 px box; the Chat bubble fills
  // its box).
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

  // Both counts shown before anything is measured
  await expect
    .poll(() => offsetOf('nav-chat'), { timeout: 30_000 })
    .not.toBeNull()
  await expect
    .poll(() => offsetOf('nav-activity'), { timeout: 30_000 })
    .not.toBeNull()

  const chat = (await offsetOf('nav-chat')) as { dx: number; dy: number }
  const bell = (await offsetOf('nav-activity')) as { dx: number; dy: number }

  // Beside the icon, as on the Chat tab: not 10 px over the bell
  expect(Math.abs(bell.dx - chat.dx)).toBeLessThanOrEqual(1)
  // At the same height from the top of the icon
  expect(Math.abs(bell.dy - chat.dy)).toBeLessThanOrEqual(1)
})
