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
  { screen, browser }: Pick<Fixtures, 'screen' | 'browser'>,
  text: string
): Promise<string[]> {
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  const message = threadWindow.getByTestId('message-hover').filter({
    hasText: text
  })
  await expect(message).toBeVisible({ timeout: 30_000 })
  const problems: string[] = []
  let reference: number[] | undefined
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
      // Left of the row, the message above stays under the pointer
      const leftOfRow = box.left - 6
      const stealsLeft =
        leftOfRow > frame.left + 2 &&
        row.contains(document.elementFromPoint(leftOfRow, y))
      row.closest('[data-message-hover]')!.setAttribute('data-probe', '1')
      return {
        size: [box.width, box.height].map(Math.round),
        stealsLeft,
        row: [box.left, box.right].map(Math.round),
        window: [frame.left, frame.right].map(Math.round),
        outside: box.left < frame.left || box.right > frame.right,
        covered
      }
    })
    // Moved, not squashed: about 240 px wide on ONE line, as on a wide window
    const [rowWidth, rowHeight] = measured.size
    reference ??= measured.size
    const squashed =
      rowWidth < 200 ||
      rowWidth > 280 ||
      Math.abs(rowWidth - reference[0]) > 4 ||
      rowHeight > 56 ||
      Math.abs(rowHeight - reference[1]) > 2
    // Not hovered: the invisible row catches no pointer, 20 px above the
    // bubble included
    await browser.mouse.move(0, 0)
    const idleCatch = await browser.evaluate(() => {
      const message = document.querySelector('[data-probe="1"]')!
      message.removeAttribute('data-probe')
      const row = message.querySelector<HTMLElement>(
        '[data-testid="message-hover-reactions"]'
      )
      if (!row) return false
      const box = row.getBoundingClientRect()
      const above = message.getBoundingClientRect().top - 20
      return [box.left + 12, box.left + box.width / 2, box.right - 12]
        .flatMap(x => [
          document.elementFromPoint(x, above),
          document.elementFromPoint(x, box.top + box.height / 2)
        ])
        .some(el => el !== null && row.contains(el))
    })
    if (
      measured.outside ||
      measured.covered.length > 0 ||
      measured.stealsLeft ||
      squashed ||
      idleCatch
    )
      problems.push(
        `${String(width)}px: ${JSON.stringify({ ...measured, squashed, idleCatch })}`
      )
  }
  return problems
}

test('the quick reactions of a short message of another person in the thread show whole', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Hover other ${stamp}`
  await createRoom(room, `Hover root ${stamp}`, ['te'])
  await signIn({ app, browser, screen })
  await openThread({ app, browser, screen }, room, stamp)
  expect(await reactionsCut({ browser, screen }, 'te')).toEqual([])
})

// Every layout that puts a short own bubble, with its avatar, on the left
const LEFT_LAYOUTS = [
  { name: 'bubbles on the left', display: { bubbleAlign: 'left' } },
  {
    name: 'bubbles on the left, compact',
    display: { bubbleAlign: 'left', density: 'compact' }
  }
]

for (const layout of LEFT_LAYOUTS)
  test(`the quick reactions of a short own message in the thread show whole, ${layout.name}`, async ({
    app,
    browser,
    screen
  }) => {
    const stamp = String(Date.now())
    const room = `Hover left ${stamp}`
    await createRoom(room, `Hover root ${stamp}`, [`Hover reply ${stamp}`])
    await signIn({ app, browser, screen })
    // Bubbles all on the left: read when the page loads
    await browser.evaluate(display => {
      localStorage.setItem(
        'twake-chat.display',
        JSON.stringify({ doNotDisturb: true, ...display })
      )
      return true
    }, layout.display)
    await expect(screen.getByTestId('room-row').first()).toBeVisible({
      timeout: 30_000
    })
    await app.open('/')
    await openThread({ app, browser, screen }, room, stamp)
    const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
    await threadWindow.getByRole('textbox').fill('ok')
    await threadWindow.getByTestId('composer-send').click()
    expect(await reactionsCut({ browser, screen }, 'ok')).toEqual([])
    await browser.evaluate(() => {
      localStorage.removeItem('twake-chat.display')
    })
  })

test('the quick reactions of a short own message in the thread show whole, bubbles on the right', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Hover right ${stamp}`
  await createRoom(room, `Hover root ${stamp}`, [`Hover reply ${stamp}`])
  await signIn({ app, browser, screen })
  await openThread({ app, browser, screen }, room, stamp)
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await threadWindow.getByRole('textbox').fill('ok')
  await threadWindow.getByTestId('composer-send').click()
  expect(await reactionsCut({ browser, screen }, 'ok')).toEqual([])
})
