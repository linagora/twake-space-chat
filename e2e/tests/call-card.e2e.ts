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
  async ({ app, browser, screen }) => {
    const stamp = String(Date.now())
    const roomId = await createRoom(`Call card ${stamp}`, 'Standup at ten')
    const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
    let isBobIn = true
    try {
      await signedIn({ app, browser, screen })
      await expect(screen.getByTestId('incoming-call')).toBeVisible({
        timeout: 30_000
      })
      await expect(screen.getByTestId('incoming-call')).toHaveCount(0, {
        timeout: 90_000
      })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)

      const card = screen.getByTestId('call-line')
      await expect(card).toBeVisible({ timeout: 30_000 })
      await expect(card).toHaveCount(1)
      await expect(card).toContainText('Incoming')
      await expect(card).toContainText('Ongoing')
      await expect(card).not.toContainText('Missed')
      await expect(card.getByRole('button', { name: 'Join' })).toBeVisible()
      await expect(screen.getByTestId('notice-missedCall')).toHaveCount(0)

      await expectNoAxeViolations(browser)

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

test(
  'in a narrow conversation column the call card holds its title and its thread button on one line',
  { timeout: 300_000 },
  async ({ app, browser, screen }) => {
    const stamp = String(Date.now())
    const roomId = await createRoom(
      `Call card narrow ${stamp}`,
      'Standup at ten'
    )
    const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
    try {
      const rootId = await callRootId(roomId)
      await bobSays(roomId, `Call card reply ${stamp}`, rootId)
      await browser.setViewport({ width: 900, height: 800 })
      await signedIn({ app, browser, screen })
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
      expect(lines.column).toBeLessThanOrEqual(560)
      expect(lines.card).toBeLessThanOrEqual(lines.column)
      expect(lines.title).toBe(1)
      expect(lines.overlap).toBe(0)
      expect(lines.thread).toBeGreaterThan(0)
      expect(lines.thread).toBeLessThan(44)
    } finally {
      bob.stop()
    }
  }
)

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
