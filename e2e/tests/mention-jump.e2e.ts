// « When someone tags me, I need to scroll all messages to find the
// message »: a round « @ » button with the number of unread mentions jumps to
// the oldest one, then the next, in the conversation or in the window of its
// thread, and goes once none is left.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  aliceSays,
  bobMentionsAlice,
  bobRoomAliceJoined,
  bobSays,
  login
} from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const FILLERS = 30

/** In the page: the message is inside the box of the timeline, highlighted. */
function isMarkedInTimeline({ id }: { id: string }): boolean {
  const message = document.getElementById(`message-${id}`)
  const timeline = document.querySelector('[data-testid="timeline"]')
  if (!message || !timeline) return false
  const box = message.getBoundingClientRect()
  const frame = timeline.getBoundingClientRect()
  const isMarked =
    message.matches('[data-highlighted]') ||
    message.querySelector('[data-highlighted]') !== null ||
    message.closest('[data-highlighted]') !== null
  return isMarked && box.top >= frame.top && box.bottom <= frame.bottom
}

/** Bob names alice in a reply of the thread of `rootId` (m.mentions). */
async function bobMentionsAliceInThread(
  roomId: string,
  rootId: string,
  text: string
): Promise<void> {
  const response = await fetch(
    `http://127.0.0.1:8008/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2emention${String(Date.now())}`,
    {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${await login('bob')}`
      },
      body: JSON.stringify({
        msgtype: 'm.text',
        body: text,
        'm.mentions': { user_ids: ['@alice:localhost'] },
        'm.relates_to': {
          rel_type: 'm.thread',
          event_id: rootId,
          is_falling_back: true,
          'm.in_reply_to': { event_id: rootId }
        }
      })
    }
  )
  expect(response.ok).toBe(true)
}

test('« @ » goes from the oldest unread mention to the next, then leaves', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Mention jump ${stamp}`
  const roomId = await bobRoomAliceJoined(name)
  const say = async (label: string): Promise<void> => {
    for (let index = 0; index < FILLERS; index += 1) {
      await bobSays(roomId, `${label} ${String(index)} ${stamp}`)
    }
  }
  await say('Before')
  const first = await bobMentionsAlice(roomId, `alice, first ${stamp}`)
  await say('Between')
  const second = await bobMentionsAlice(roomId, `alice, second ${stamp}`)
  await say('After')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const button = screen.getByTestId('jump-to-mention')
  await expect(button).toHaveAttribute(
    'aria-label',
    'Jump to mention, 2 unread mentions',
    { timeout: 30_000 }
  )
  // The room opened at its first unread: gone up, both buttons show, « @ »
  // above « Jump to latest », neither over the other
  await expect(screen.getByTestId('jump-to-latest')).toBeVisible()
  const isAbove = await browser.evaluate(() => {
    const box = (id: string): DOMRect | undefined =>
      document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect()
    const mention = box('jump-to-mention')
    const latest = box('jump-to-latest')
    return Boolean(mention && latest && mention.bottom <= latest.top)
  })
  expect(isAbove).toBe(true)

  const isShown = (id: string): Promise<boolean> =>
    browser.evaluate(isMarkedInTimeline, { id })

  // By the keyboard
  await button.press('Enter')
  await expect.poll(() => isShown(first), { timeout: 10_000 }).toBe(true)
  // Read as it shows (D575): one mention left
  await expect(button).toHaveAttribute(
    'aria-label',
    'Jump to mention, 1 unread mention',
    { timeout: 15_000 }
  )

  await button.click()
  await expect.poll(() => isShown(second), { timeout: 10_000 }).toBe(true)
  await expect(screen.getByTestId('jump-to-mention')).toHaveCount(0, {
    timeout: 15_000
  })
  // The keyboard stays in the conversation
  await expect
    .poll(() =>
      browser.evaluate(
        () =>
          document
            .querySelector('[data-testid="timeline"]')
            ?.contains(document.activeElement) ?? false
      )
    )
    .toBe(true)
})

// Received while away: the sync of the sign-in does not bring it, the room
// reads its history back to where alice stopped, and marks nothing read
// before (Clément, 2026-11-27)
test('« @ » counts and reaches a mention sent far back, before sign-in', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Mention away ${stamp}`
  const roomId = await bobRoomAliceJoined(name)
  // Where alice stopped: her own message
  await aliceSays(roomId, `Alice leaves ${stamp}`)
  const firstUnread = `While away 0 ${stamp}`
  for (let index = 0; index < 20; index += 1) {
    await bobSays(roomId, `While away ${String(index)} ${stamp}`)
  }
  const mention = await bobMentionsAlice(roomId, `alice, far back ${stamp}`)
  for (let index = 0; index < 90; index += 1) {
    await bobSays(roomId, `Later ${String(index)} ${stamp}`)
  }
  await signIn(fixtures)
  await openRoom(fixtures, name)

  // At the first unread message, not at the first the sync brought
  await expect(screen.getByText(firstUnread)).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByText('New messages')).toBeVisible()
  const button = screen.getByTestId('jump-to-mention')
  await expect(button).toHaveAttribute(
    'aria-label',
    'Jump to mention, 1 unread mention'
  )

  await button.click()

  await expect
    .poll(() => browser.evaluate(isMarkedInTimeline, { id: mention }), {
      timeout: 10_000
    })
    .toBe(true)
  await expect(screen.getByTestId('jump-to-mention')).toHaveCount(0, {
    timeout: 15_000
  })
})

test('« @ » opens the thread of a mention on the reply', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Mention thread ${stamp}`
  const reply = `alice, in the thread ${stamp}`
  const roomId = await bobRoomAliceJoined(name)
  const rootId = await bobSays(roomId, `Thread root ${stamp}`)
  // Alice takes part: the window of the thread opens folded (D692)
  await aliceSays(roomId, `Alice in the thread ${stamp}`, rootId)
  await bobMentionsAliceInThread(roomId, rootId, reply)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true', {
    timeout: 30_000
  })

  await screen.getByTestId('jump-to-mention').click()

  await expect(threadWindow).toHaveAttribute('data-minimized', 'false')
  await expect(threadWindow.getByText(reply)).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('jump-to-mention')).toHaveCount(0, {
    timeout: 15_000
  })
})
