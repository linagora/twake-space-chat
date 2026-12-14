// The call card is the root of the call thread (asked by Clément,
// 2026-11-25; updates D105, D577, D682). Bob starts a call in a channel: his
// app sends the root of the call thread, then rings. Alice, who neither
// answers nor declines, sees ONE card, that root: while the call goes on it
// says so and offers « Join », with no « Missed » even once the ring is over;
// after the call, « Missed », with no separate call bubble. Wording chosen
// for a call that goes on: « Ongoing ». Written for the nightly run (D616):
// never run on a pull request, by hand or locally.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { bobJoinsTheCall } from './callBob'
import { signedIn } from './flows'
import { bobSays, createRoom, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test(
  'a call started in a channel is one card, its thread root: « Join » while it goes on, « Missed » after',
  { timeout: 300_000 },
  async fixtures => {
    const { app, screen } = fixtures
    const stamp = String(Date.now())
    const roomId = await createRoom(`Call card ${stamp}`, 'Standup at ten')
    const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
    let isBobIn = true
    try {
      await signedIn(fixtures)
      // Bob rang the room (MSC4075): Alice lets the ring end, a minute (D579),
      // without answering nor declining
      await expect(screen.getByTestId('incoming-call')).toBeVisible({
        timeout: 30_000
      })
      await expect(screen.getByTestId('incoming-call')).toHaveCount(0, {
        timeout: 90_000
      })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)

      // The call goes on: one card, the root of its thread, with « Join »
      const card = screen.getByTestId('call-line')
      await expect(card).toBeVisible({ timeout: 30_000 })
      await expect(card).toHaveCount(1)
      await expect(card).toContainText('Incoming')
      await expect(card).toContainText('Ongoing')
      await expect(card).not.toContainText('Missed')
      await expect(card.getByRole('button', { name: 'Join' })).toBeVisible()
      // The ring is over, the call is not: no missed call of its own
      await expect(screen.getByTestId('notice-missedCall')).toHaveCount(0)

      await expectNoAxeViolations(fixtures.browser)

      // Bob hangs up, nobody is left in the call: the same card, « Missed »
      bob.stop()
      isBobIn = false
      await expect(screen.getByTestId('call-line-status')).toHaveText(
        'Missed',
        { timeout: 60_000 }
      )
      await expect(screen.getByTestId('call-line')).toHaveCount(1)
      await expect(
        screen.getByTestId('call-line').getByRole('button', { name: 'Join' })
      ).toHaveCount(0)
      await expect(screen.getByTestId('notice-missedCall')).toHaveCount(0)
    } finally {
      if (isBobIn) bob.stop()
    }
  }
)

// Need (Clément, 2026-12-14, screenshot): in a narrow conversation column
// (about 370 px) the call card was squeezed to 250 px: its title broke on two
// lines, and the thread button under it on two to four. The card stays inside
// the column and holds both on one line. No simple way to narrow the column
// of a wide window here (the info pane floats over it): a 900 px window, whose
// column beside the 360 px room list stays under 560 px, still above the 769 px
// of phones. Written for the nightly run (D616), never run by hand.
test(
  'in a narrow conversation column the call card holds its title and its thread button on one line',
  { timeout: 300_000 },
  async fixtures => {
    const { app, screen, browser } = fixtures
    const stamp = String(Date.now())
    const roomId = await createRoom(
      `Call card narrow ${stamp}`,
      'Standup at ten'
    )
    const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
    try {
      // One reply in the thread of the call root, so that its button shows
      const rootId = await callRootId(roomId)
      await bobSays(roomId, `Call card reply ${stamp}`, rootId)
      await browser.setViewport({ width: 900, height: 800 })
      await signedIn(fixtures)
      await browser.evaluate(() => {
        localStorage.setItem(
          'twake-chat.display',
          JSON.stringify({ doNotDisturb: true, bubbleAlign: 'left' })
        )
        return true
      })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      const card = screen.getByTestId('call-line')
      await expect(card).toBeVisible({ timeout: 30_000 })
      const threadButton = screen.getByTestId('thread-card')
      await expect(threadButton).toBeVisible({ timeout: 30_000 })
      await expect(threadButton).toContainText(/1 comment/)
      await expect(threadButton.getByText(/Last reply/)).toBeHidden()
      // « Join » stays on the card, whatever the room left it
      await expect(card.getByTestId('call-line-join')).toBeVisible()
      const lines = await browser.evaluate(() => {
        const count = (element: Element): number => {
          const style = getComputedStyle(element)
          return Math.round(
            element.getBoundingClientRect().height /
              parseFloat(style.lineHeight)
          )
        }
        const root = document.querySelector('[data-testid="call-line"]')
        const log = document.querySelector('[role="log"]')
        const title = [...(root?.querySelectorAll('*') ?? [])].find(
          element =>
            element.children.length === 0 &&
            /^Incoming/.test(element.textContent ?? '')
        )
        const thread = document.querySelector('[data-testid="thread-card"]')
        const join = root
          ?.querySelector('[data-testid="call-line-join"]')
          ?.getBoundingClientRect()
        const titleBox = title?.getBoundingClientRect()
        return {
          // Join moved to a line of its own when it does not fit: it never
          // overlaps the title (no shared area), whichever side it sits
          overlap:
            join && titleBox
              ? Math.max(
                  0,
                  Math.min(join.right, titleBox.right) -
                    Math.max(join.left, titleBox.left)
                ) *
                Math.max(
                  0,
                  Math.min(join.bottom, titleBox.bottom) -
                    Math.max(join.top, titleBox.top)
                )
              : -1,
          column: log?.getBoundingClientRect().width ?? 0,
          card: root?.getBoundingClientRect().width ?? 0,
          title: title ? count(title) : 0,
          thread: thread?.getBoundingClientRect().height ?? 0
        }
      })
      // The column is narrow, the card stays inside it, both hold on one line
      expect(lines.column).toBeLessThanOrEqual(560)
      expect(lines.card).toBeLessThanOrEqual(lines.column)
      expect(lines.title).toBe(1)
      // « Join » is on the card (measured) and does not overlap the title
      expect(lines.overlap).toBe(0)
      // One line: a 32 px pill, far below two stacked lines of text
      expect(lines.thread).toBeGreaterThan(0)
      expect(lines.thread).toBeLessThan(44)
    } finally {
      bob.stop()
    }
  }
)

/** The root of the call thread of the room (D105), as Bob reads the room. */
async function callRootId(roomId: string): Promise<string> {
  const response = await fetch(
    `http://127.0.0.1:8008/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=50`,
    { headers: { authorization: `Bearer ${await login('bob')}` } }
  )
  const page = (await response.json()) as {
    chunk: { event_id: string; content: Record<string, unknown> }[]
  }
  const root = page.chunk.find(
    event => 'app.twake.chat.call_thread' in event.content
  )
  if (!root) throw new Error('no call thread root in the room')
  return root.event_id
}
