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
  async ({ app, browser, screen }) => {
    const { roomId, strangerId, stranger } = await aliceDirectRoomWithStranger()
    await answerAsAssistant(
      { browser },
      {
        userId: strangerId,
        deviceId: 'A',
        masterKey: 'none'
      }
    )
    await browser.addInitScript('delete window.SharedWorker')
    await strangerAsks(stranger, roomId, 'Shall I wait for your call?')
    await signIn({ app, browser, screen })
    await expect(screen.getByTestId('room-list')).toBeVisible({
      timeout: 30_000
    })
    const card = screen.getByTestId('assistant-question-card')
    await expect(card).toBeVisible({ timeout: 30_000 })

    const callRoom = await createRoom(
      `Declined call ${String(Date.now())}`,
      'Call me'
    )
    const bob = await bobJoinsTheCall(app.baseUrl ?? '', callRoom)
    try {
      const ring = screen.getByTestId('incoming-call')
      await expect(ring).toBeVisible({ timeout: 30_000 })
      await expect(card).toHaveCount(0)

      await screen.getByTestId('decline-call').click()

      await expect(ring).toHaveCount(0)
      await expect(card).toBeVisible({ timeout: 2_000 })
      await expect(card.getByTestId('question-body')).toHaveText(
        'Shall I wait for your call?'
      )
    } finally {
      bob.stop()
    }
  }
)
