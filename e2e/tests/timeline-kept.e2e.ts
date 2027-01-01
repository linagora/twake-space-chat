import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { bobReplies, bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test(
  'a message still goes to the one it quotes once an older page is read and the info was open',
  { timeout: 180_000 },
  async ({ app, browser, screen }) => {
    const stamp = String(Date.now())
    const name = `Timeline kept ${stamp}`
    const quoted = `Where do we meet ${stamp}`
    const answer = `At the station ${stamp}`
    const roomId = await createRoom(name, `Start ${stamp}`)
    for (let i = 0; i < 80; i++) await bobSays(roomId, `filler ${String(i)}`)
    const quotedId = await bobSays(roomId, quoted)
    await bobReplies(roomId, quotedId, answer)
    await signIn({ app, browser, screen })
    await openRoom({ screen }, name)

    const messages = screen.getByTestId('message')
    const reply = messages.filter({ hasText: answer })
    await expect(reply).toBeVisible({ timeout: 30_000 })
    const before = await messages.count()
    await screen.getByRole('button', { name: 'Load earlier messages' }).click()
    await expect
      .poll(() => messages.count(), { timeout: 30_000 })
      .toBeGreaterThan(before)
    await showRoomInfo({ screen })
    await reply.getByTestId('message-quote').click()

    await expect
      .poll(() => browser.evaluate(() => window.location.search))
      .toContain(`event=${encodeURIComponent(quotedId)}`)
  }
)
