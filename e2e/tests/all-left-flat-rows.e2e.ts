// « All on the left » is a flat row (Clément, 2026-12-04): no bubble, a header
// line (name left, time right) over the text, the row over the whole width.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('with all bubbles on the left, a message is a flat row: a header with the name and the time, no bubble, the whole width', async fixtures => {
  const { screen, browser, app } = fixtures
  const stamp = String(Date.now())
  const room = `Flat rows ${stamp}`
  const long = `Flat long ${stamp} ${'a very long sentence that runs on '.repeat(12)}`
  await createRoom(room, `Flat root ${stamp}`, [long, `Flat next ${stamp}`])
  await signIn(fixtures)
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ doNotDisturb: true, bubbleAlign: 'left' })
    )
    return true
  })
  await app.open('/')
  await openRoom(fixtures, room)

  const first = screen.getByTestId('message').filter({ hasText: long }).first()
  await expect(first).toBeVisible({ timeout: 30_000 })
  // No bubble paper, no tail
  await expect(first.getByTestId('bubble-tail')).toHaveCount(0)
  // The header: the name, then the time
  const header = first.getByTestId('message-header')
  await expect(header).toBeVisible()
  const name = (await header
    .getByTestId('message-author')
    .first()
    .boundingBox())!
  const headerBox = (await header.boundingBox())!
  const rowBox = (await first.boundingBox())!
  expect(headerBox.x + headerBox.width).toBeGreaterThan(
    rowBox.x + rowBox.width - 48
  )
  expect(name.x).toBeLessThan(rowBox.x + rowBox.width / 2)
  // The text wraps at the right edge of the pane: wider than the old cap
  const text = (await first.getByText(long.slice(0, 20)).boundingBox())!
  expect(text.width).toBeGreaterThan(520)
  expect(text.x).toBeGreaterThanOrEqual(name.x - 1)

  // A following message of the same author: no header, its time on the right
  const next = screen
    .getByTestId('message')
    .filter({ hasText: `Flat next ${stamp}` })
  await expect(next).toBeVisible()
  await expect(next.getByTestId('message-header')).toHaveCount(0)
  await expect(next.getByTestId('message-time')).toBeVisible()
})

test('with all bubbles on the left, every time is on the same right edge, and the toolbar of the hover never covers it', async fixtures => {
  const { screen, browser, app } = fixtures
  const stamp = String(Date.now())
  const room = `Flat edge ${stamp}`
  const short = `Flat short ${stamp}`
  const long = `Flat long ${stamp} ${'a very long sentence that runs on '.repeat(12)}`
  await createRoom(room, `Flat root ${stamp}`, [short, long])
  await signIn(fixtures)
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ doNotDisturb: true, bubbleAlign: 'left' })
    )
    return true
  })
  await app.open('/')
  await openRoom(fixtures, room)

  const shortRow = screen.getByTestId('message').filter({ hasText: short })
  const longRow = screen.getByTestId('message').filter({ hasText: long })
  await expect(shortRow).toBeVisible({ timeout: 30_000 })
  await expect(longRow).toBeVisible()
  const shortTime = shortRow.getByTestId('message-time')
  const longTime = longRow.getByTestId('message-time')
  const box = async (locator: typeof shortTime) =>
    (await locator.boundingBox())!
  const shortRowBox = await box(shortRow)
  const shortTimeBox = await box(shortTime)
  const longTimeBox = await box(longTime)
  const right = (b: { x: number; width: number }): number => b.x + b.width
  // The time of a short message is at the right edge of its row...
  expect(right(shortTimeBox)).toBeGreaterThan(right(shortRowBox) - 48)
  // ...where the time of a long message is
  expect(
    Math.abs(right(shortTimeBox) - right(longTimeBox))
  ).toBeLessThanOrEqual(2)

  // On hover the toolbar floats above the row: its box does not meet the time
  await shortRow.hover()
  const toolbar = shortRow.getByTestId('message-toolbar')
  await expect(toolbar).toBeVisible()
  const bar = await box(toolbar)
  const time = await box(shortTime)
  const meets =
    bar.x < time.x + time.width &&
    time.x < bar.x + bar.width &&
    bar.y < time.y + time.height &&
    time.y < bar.y + bar.height
  expect(meets).toBe(false)
})
