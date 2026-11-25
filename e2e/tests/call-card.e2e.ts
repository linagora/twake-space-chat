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
import { createRoom } from './rooms'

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
