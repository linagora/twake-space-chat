// The quick reactions over a hovered message float over the top right of its
// bubble, about 240 px wide. In a thread window, a short bubble that sits on
// the left (a message of another person, or an own one when the bubbles are
// all on the left) leaves that row hanging out of the left of the window: it
// must still show whole, never cut by the message row or by the window.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const WIDTHS = [1280, 700, 420, 360, 280]

async function openThread(
  fixtures: Fixtures,
  room: string,
  stamp: string
): Promise<void> {
  const { screen } = fixtures
  await openRoom(fixtures, room)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  await expect(screen.getByRole('dialog', { name: 'Thread' })).toContainText(
    `Hover root ${stamp}`,
    { timeout: 30_000 }
  )
}

/**
 * At each width of the window, hover the message and list where the row of
 * quick reactions is cut: whole when it lies inside the thread window and is
 * the element met at its two ends and its centre.
 */
async function reactionsCut(
  { screen, browser }: Fixtures,
  text: string
): Promise<string[]> {
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  const message = threadWindow.getByTestId('message-hover').filter({
    hasText: text
  })
  await expect(message).toBeVisible({ timeout: 30_000 })
  const problems: string[] = []
  for (const width of WIDTHS) {
    await browser.setViewport({ width, height: 800 })
    await browser.mouse.move(0, 0)
    await expect(threadWindow).toBeVisible()
    await message.hover()
    await expect(message.getByTestId('message-hover-reactions')).toBeVisible()
    const measured = await browser.evaluate(() => {
      const panel = document.querySelector('[data-testid="thread-panel"]')!
      const row = panel.querySelector<HTMLElement>(
        '[data-message-hover]:hover [data-testid="message-hover-reactions"]'
      )!
      const box = row.getBoundingClientRect()
      const frame = panel.getBoundingClientRect()
      const y = box.top + box.height / 2
      const covered = [box.left + 12, box.left + box.width / 2, box.right - 12]
        .filter(x => !row.contains(document.elementFromPoint(x, y)))
        .map(Math.round)
      return {
        row: [box.left, box.right].map(Math.round),
        window: [frame.left, frame.right].map(Math.round),
        outside: box.left < frame.left || box.right > frame.right,
        covered
      }
    })
    if (measured.outside || measured.covered.length > 0)
      problems.push(`${String(width)}px: ${JSON.stringify(measured)}`)
  }
  return problems
}

test('the quick reactions of a short message of another person in the thread show whole', async fixtures => {
  const stamp = String(Date.now())
  const room = `Hover other ${stamp}`
  await createRoom(room, `Hover root ${stamp}`, ['te'])
  await signIn(fixtures)
  await openThread(fixtures, room, stamp)
  expect(await reactionsCut(fixtures, 'te')).toEqual([])
})

test('the quick reactions of a short own message in the thread show whole, bubbles on the left', async fixtures => {
  const { screen, browser, app } = fixtures
  const stamp = String(Date.now())
  const room = `Hover left ${stamp}`
  await createRoom(room, `Hover root ${stamp}`, [`Hover reply ${stamp}`])
  await signIn(fixtures)
  // Bubbles all on the left: read when the page loads
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ doNotDisturb: true, bubbleAlign: 'left' })
    )
    return true
  })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })
  await app.open('/')
  await openThread(fixtures, room, stamp)
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await threadWindow.getByRole('textbox').fill('ok')
  await threadWindow.getByTestId('composer-send').click()
  expect(await reactionsCut(fixtures, 'ok')).toEqual([])
  await browser.evaluate(() => {
    localStorage.removeItem('twake-chat.display')
  })
})

test('the quick reactions of a short own message in the thread show whole, bubbles on the right', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const room = `Hover right ${stamp}`
  await createRoom(room, `Hover root ${stamp}`, [`Hover reply ${stamp}`])
  await signIn(fixtures)
  await openThread(fixtures, room, stamp)
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await threadWindow.getByRole('textbox').fill('ok')
  await threadWindow.getByTestId('composer-send').click()
  expect(await reactionsCut(fixtures, 'ok')).toEqual([])
})
