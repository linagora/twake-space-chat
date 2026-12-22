import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReplies, bobSays, createRoom } from './rooms'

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
    await expect(
      screen.getByTestId('message').filter({ hasText: quoted })
    ).toHaveCount(1)
  }
)
