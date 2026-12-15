// Clément, 2026-11-25 (reverses D88 « in a thread nothing changes: replies
// there have no quote »): a message of a thread offers « Reply », as in the
// room; the answer stays in the thread and quotes it. The replies of a thread
// show who has seen them (D470), as the room does.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  bobReadsLastOfThread,
  bobReadsThread,
  bobSays,
  createRoom
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a reply of a thread answers one of its messages with a quote, and stays in the thread', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Thread reply ${stamp}`
  const rootText = `Thread reply root ${stamp}`
  const quoted = `Who brings the cake ${stamp}`
  const answer = `I bring it ${stamp}`
  const roomId = await createRoom(room, `Thread reply start ${stamp}`)
  const rootId = await bobSays(roomId, rootText)
  const quotedId = await bobSays(roomId, quoted, rootId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)

  await screen
    .getByTestId('message')
    .filter({ hasText: rootText })
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  const bubble = threadWindow.getByTestId('message').filter({ hasText: quoted })
  await expect(bubble).toBeVisible({ timeout: 30_000 })

  // A right click on Bob's message opens its menu at the pointer, with Reply
  await bubble.getByTestId('message-hover').click({ button: 'right' })
  await screen.getByTestId('message-reply').click()
  const bar = threadWindow.getByTestId('composer-context')
  await expect(bar).toContainText(/Replying to bob/i)
  await expect(bar).toContainText(quoted)
  await threadWindow.getByTestId('composer-input').fill(answer)
  await threadWindow.getByTestId('composer-send').click()

  // The bubble in the thread quotes the message answered
  const sent = threadWindow.getByTestId('message').filter({ hasText: answer })
  await expect(sent.getByTestId('message-quote')).toContainText(quoted, {
    timeout: 30_000
  })
  await expect(bar).toHaveCount(0)
  // In the thread, not in the room
  await expect(screen.getByTestId('timeline').first()).not.toContainText(answer)
  // What other clients read: a reply of the thread that quotes, not a fallback
  const last = await bobReadsLastOfThread(roomId, rootId)
  expect(last.content.body).toBe(answer)
  expect(last.content['m.relates_to']).toEqual({
    rel_type: 'm.thread',
    event_id: rootId,
    is_falling_back: false,
    'm.in_reply_to': { event_id: quotedId }
  })
})

test('a reply of a thread shows the avatar of whoever has seen it, once they read the thread (D470)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Thread seen ${stamp}`
  const rootText = `Thread seen root ${stamp}`
  const mine = `Read me in the thread ${stamp}`
  const roomId = await createRoom(room, `Thread seen start ${stamp}`)
  const rootId = await bobSays(roomId, rootText)
  await bobSays(roomId, `Bob in the thread ${stamp}`, rootId)
  await signIn({ app, browser, screen })
  // The readers as avatars, a choice of the settings (D470)
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('seen-style-avatars').click()
  await openRoom({ screen }, room)

  await screen
    .getByTestId('message')
    .filter({ hasText: rootText })
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await threadWindow.getByTestId('composer-input').fill(mine)
  await threadWindow.getByTestId('composer-send').click()
  const reply = threadWindow.getByTestId('message').filter({ hasText: mine })
  await expect(reply).toBeVisible({ timeout: 30_000 })
  await expect(reply.getByTestId('seen-by')).toHaveCount(0)

  // Bob reads the thread: his avatar comes under the reply he read
  await bobReadsThread(roomId, rootId)
  const seen = reply.getByTestId('seen-by')
  await expect(seen).toHaveAttribute('data-variant', 'avatars', {
    timeout: 30_000
  })
  await expect(seen.getByRole('img', { name: /seen by bob/i })).toBeVisible()
  // Never on the root of the thread, nor under his own reply
  await expect(
    threadWindow
      .getByTestId('message')
      .filter({ hasText: `Bob in the thread ${stamp}` })
      .getByTestId('seen-by')
  ).toHaveCount(0)
  await expect(
    threadWindow
      .getByTestId('message')
      .filter({ hasText: rootText })
      .getByTestId('seen-by')
  ).toHaveCount(0)

  // Back to the default, the ticks alone, for the tests after this one
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('seen-style-ticks').click()
})
