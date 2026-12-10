// « All on the left » is a flat row (Clément, 2026-12-04): no bubble, a header
// line (the name, then its time right after it) over the text, the content
// column up to 900 px (2026-12-07); a following message has no time (the no-time
// case is in `all-left-figma.e2e.ts`).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('with all bubbles on the left, a message is a flat row: a header with the name and the time on one baseline, 16 px after the avatar, no bubble, the whole width', async fixtures => {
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

  // Hierarchy of the header (designer, 2026-12-10): 16 px between the avatar
  // and the content, the name as large as the text, name and time on one line
  const avatar = (await first
    .getByTestId('message-author')
    .first()
    .boundingBox())!
  expect(Math.abs(text.x - (avatar.x + avatar.width) - 16)).toBeLessThanOrEqual(
    1
  )
  const sizes = await first.evaluate(row => {
    const label = row.querySelector(
      '[data-testid="message-header"] .MuiTypography-root'
    )!
    const body = getComputedStyle(label)
    const copy = [...row.querySelectorAll('div')].find(
      node => node.dir === 'auto' && node.textContent?.startsWith('Flat long')
    )!
    const copyStyle = getComputedStyle(copy)
    return {
      nameSize: body.fontSize,
      nameLine: body.lineHeight,
      textSize: copyStyle.fontSize,
      textLine: copyStyle.lineHeight
    }
  })
  expect(sizes.nameSize).toBe(sizes.textSize)
  expect(sizes.nameLine).toBe(sizes.textLine)
  expect(await header.evaluate(node => getComputedStyle(node).alignItems)).toBe(
    'baseline'
  )

  // A following message of the same author: no header
  const next = screen
    .getByTestId('message')
    .filter({ hasText: `Flat next ${stamp}` })
  await expect(next).toBeVisible()
  await expect(next.getByTestId('message-header')).toHaveCount(0)
})
