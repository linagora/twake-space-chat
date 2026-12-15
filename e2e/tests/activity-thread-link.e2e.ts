// A mention, or a reaction on a message of the user, whose message is a reply
// in a thread: its row of the Activity opens that thread at the message,
// highlighted (report of Clément on ng, 2026-11-25: the room opened, no
// thread, the message nowhere to be seen).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { aliceSays, bobReacts, bobSays, createRoom, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/** Bob names alice in a reply of the thread of `rootId` (m.mentions). */
async function bobMentionsAliceInThread(
  roomId: string,
  rootId: string,
  text: string
): Promise<string> {
  const response = await fetch(
    `http://127.0.0.1:8008/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2ethreadmention${String(Date.now())}`,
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
  const json = (await response.json()) as { event_id?: string }
  if (!response.ok || !json.event_id) throw new Error(JSON.stringify(json))
  return json.event_id
}

test('a mention in a thread reply opens the thread, the reply highlighted', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Thread mention ${stamp}`
  const roomId = await createRoom(name, `Hello ${stamp}`)
  const rootId = await bobSays(roomId, `A question ${stamp}`)
  const reply = `alice, your view ${stamp}`
  await bobMentionsAliceInThread(roomId, rootId, reply)
  await bobSays(roomId, `In the room after ${stamp}`)
  await signIn({ app, browser, screen })

  await screen.getByTestId('nav-activity').click()
  const row = screen.getByTestId('activity-mention').filter({ hasText: reply })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await row.click()

  const thread = screen.getByTestId('thread-panel')
  const message = thread.getByTestId('message').filter({ hasText: reply })
  await expect(message).toBeVisible({ timeout: 30_000 })
  await expect(message).toHaveAttribute('data-highlighted', 'true', {
    timeout: 30_000
  })
  // The room beside it still reaches its latest message
  await expect(screen.getByTestId('timeline')).toContainText(
    `In the room after ${stamp}`,
    { timeout: 30_000 }
  )
})

test('a reaction on an own thread reply opens the thread, the reply highlighted', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Thread reaction link ${stamp}`
  const roomId = await createRoom(name, `Hello ${stamp}`)
  const rootId = await bobSays(roomId, `A question ${stamp}`)
  const mine = `My answer ${stamp}`
  const mineId = await aliceSays(roomId, mine, rootId)
  await bobReacts(roomId, mineId, '👍')
  await signIn({ app, browser, screen })

  await screen.getByTestId('nav-activity').click()
  const row = screen.getByTestId('activity-reaction').filter({ hasText: mine })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await row.click()

  const thread = screen.getByTestId('thread-panel')
  const message = thread.getByTestId('message').filter({ hasText: mine })
  await expect(message).toBeVisible({ timeout: 30_000 })
  await expect(message).toHaveAttribute('data-highlighted', 'true', {
    timeout: 30_000
  })
})
