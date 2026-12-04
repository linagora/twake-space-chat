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
