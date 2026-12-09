// « All on the left » is a flat row (Clément, 2026-12-04): no bubble, a header
// line (the name, then its time right after it) over the text, the content
// column up to 900 px (2026-12-07); the time of a following message is in the
// avatar column, on hover.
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
  // The time stands right after the name, not at the edge of the row
  const headerTime = (await header.getByTestId('message-time').boundingBox())!
  expect(headerTime.x).toBeGreaterThanOrEqual(name.x + name.width - 1)
  expect(headerTime.x - (name.x + name.width)).toBeLessThan(200)
  expect(name.x).toBeLessThan(rowBox.x + rowBox.width / 2)
  // The text wraps at 900 px at most, past the old cap of 520 px
  const text = (await first.getByText(long.slice(0, 20)).boundingBox())!
  expect(text.width).toBeGreaterThan(520)
  expect(text.width).toBeLessThanOrEqual(900)
  expect(text.x).toBeGreaterThanOrEqual(name.x - 1)

  // A following message of the same author: no header
  const next = screen
    .getByTestId('message')
    .filter({ hasText: `Flat next ${stamp}` })
  await expect(next).toBeVisible()
  await expect(next.getByTestId('message-header')).toHaveCount(0)
})

test('with all bubbles on the left, the time of a following message shows in the avatar column on hover, and the toolbar never covers it', async fixtures => {
  const { screen, browser, app } = fixtures
  const stamp = String(Date.now())
  const room = `Flat edge ${stamp}`
  const short = `Flat short ${stamp}`
  await createRoom(room, `Flat root ${stamp}`, [short])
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
  await expect(shortRow).toBeVisible({ timeout: 30_000 })
  const time = shortRow.getByTestId('message-time')
  const box = async (locator: typeof time) => (await locator.boundingBox())!
  // Shown on hover only (a mouse can hover here)
  await screen
    .getByTestId('message')
    .filter({ hasText: `Flat root ${stamp}` })
    .hover()
  await expect(time).toHaveCSS('opacity', '0')
  await shortRow.hover()
  await expect(time).toHaveCSS('opacity', '1')
  // In the avatar column: left of the text, with the bare time only
  const textBox = (await shortRow.getByText(short).boundingBox())!
  const timeBox = await box(time)
  expect(timeBox.x + timeBox.width).toBeLessThanOrEqual(textBox.x)
  await expect(time).not.toContainText('edited')

  // On hover the toolbar floats above the row: its box does not meet the time
  const toolbar = shortRow.getByTestId('message-toolbar')
  await expect(toolbar).toBeVisible()
  const bar = await box(toolbar)
  const meets =
    bar.x < timeBox.x + timeBox.width &&
    timeBox.x < bar.x + bar.width &&
    bar.y < timeBox.y + timeBox.height &&
    timeBox.y < bar.y + bar.height
  expect(meets).toBe(false)
})
