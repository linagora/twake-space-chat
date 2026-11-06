// A call declined in this tab rings no more in this tab: the question card of
// the assistant, kept away while a call rings (D193), comes back at once,
// not at the next reading of the calls (5 s). A group call with its ring
// (MSC4075): no helper starts a call without one, the 60 s case of a direct
// call is covered by the unit spec of IncomingCallBanner.
// A new user plays the assistant of alice, as in assistant-question-card.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { bobJoinsTheCall } from './callBob'
import { signIn } from './flows'
import { aliceDirectRoomWithStranger, createRoom, strangerAsks } from './rooms'
import { answerAsAssistant } from './sideService'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test(
  'declined, the call lets the question card of the assistant come back at once',
  { timeout: 300_000 },
  async fixtures => {
    const { app, browser, screen } = fixtures
    const { roomId, strangerId, stranger } = await aliceDirectRoomWithStranger()
    await answerAsAssistant(fixtures, {
      userId: strangerId,
      deviceId: 'A',
      masterKey: 'none'
    })
    // The client in the page: the routes of the page do not see the
    // requests of a shared worker
    await browser.addInitScript('delete window.SharedWorker')
    await strangerAsks(stranger, roomId, 'Shall I wait for your call?')
    // Rings are under test: no « Do not disturb »
    await signIn(fixtures, 'alice', { rings: true })
    await expect(screen.getByTestId('room-list')).toBeVisible({
      timeout: 30_000
    })
    const card = screen.getByTestId('assistant-question-card')
    // Control: the card shows before any call
    await expect(card).toBeVisible({ timeout: 30_000 })

    const callRoom = await createRoom(
      `Declined call ${String(Date.now())}`,
      'Call me'
    )
    const bob = await bobJoinsTheCall(app.baseUrl ?? '', callRoom)
    try {
      const ring = screen.getByTestId('incoming-call')
      await expect(ring).toBeVisible({ timeout: 30_000 })
      // While it rings, the card keeps away
      await expect(card).toHaveCount(0)

      await screen.getByTestId('decline-call').click()

      await expect(ring).toHaveCount(0)
      // Under the 5 s of the next reading of the calls: this tab knows it
      // declined, it does not wait to be told
      await expect(card).toBeVisible({ timeout: 2_000 })
      await expect(card.getByTestId('question-body')).toHaveText(
        'Shall I wait for your call?'
      )
    } finally {
      bob.stop()
    }
  }
)
