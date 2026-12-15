// A reply shows the author and the text of the message it answers without any
// click, even when that message is older than the history loaded (Clément,
// 2026-12-02: « Message not loaded » in the quote of replies).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReplies, bobSays, createRoom } from './rooms'

/** More than the 20 messages of the sync and a page of 30 above them. */
const FILLERS = 80

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test(
  'a reply to a message far back shows its author and its text, without a click',
  { timeout: 180_000 },
  async ({ app, browser, screen }) => {
    const stamp = String(Date.now())
    const name = `Quote far back ${stamp}`
    const quoted = `Where do we meet ${stamp}`
    const answer = `At the station ${stamp}`
    const roomId = await createRoom(name, `Quote start ${stamp}`)
    const quotedId = await bobSays(roomId, quoted)
    for (let i = 0; i < FILLERS; i++) {
      await bobSays(roomId, `filler ${String(i)}`)
    }
    await bobReplies(roomId, quotedId, answer)
    await signIn({ app, browser, screen })
    await openRoom({ screen }, name)

    const reply = screen.getByTestId('message').filter({ hasText: answer })
    await expect(reply).toBeVisible({ timeout: 30_000 })
    const quote = reply.getByTestId('message-quote')
    await expect(quote).toContainText(quoted, { timeout: 30_000 })
    await expect(quote).toContainText(/bob/i)
    // The message itself is not in the conversation: its quote alone is
    await expect(
      screen.getByTestId('message').filter({ hasText: quoted })
    ).toHaveCount(1)
  }
)
