// Start a call without ringing (Clément, 2026-12-10; MSC4075
// `notification_type: "notification"`). The screen before a call that starts
// has « Call » and « Start without ringing ». Alice picks the second: she is in
// the call, the room holds a notification of the call and no ring, and the
// conversation shows the card of the call (no « Missed call »). What the
// others see (no ringing dialog, the card with « Join ») is pinned in the unit
// specs: the e2e browser is Alice alone. Written for the nightly run (D616):
// never run on a pull request, by hand or locally.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signedIn } from './flows'
import { createRoom, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
const NOTIFICATION = 'org.matrix.msc4075.rtc.notification'

/** The `notification_type` of each call notification of the room, newest first. */
async function notificationTypesOf(roomId: string): Promise<unknown[]> {
  const token = await login('bob')
  const filter = encodeURIComponent(JSON.stringify({ types: [NOTIFICATION] }))
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=10&filter=${filter}`,
    { headers: { Authorization: `Bearer ${token}` } }
  )
  const body = (await response.json()) as {
    chunk: { content: { notification_type?: unknown } }[]
  }
  return body.chunk.map(event => event.content.notification_type)
}

test(
  'a call started without ringing notifies the room and rings nobody',
  { timeout: 300_000 },
  async fixtures => {
    const { app, screen } = fixtures
    const roomId = await createRoom(
      `Quiet call ${String(Date.now())}`,
      'Join when you want'
    )
    await signedIn(fixtures)
    await app.open(`/rooms/${encodeURIComponent(roomId)}`)

    await screen.getByTestId('start-call').click({ timeout: 60_000 })
    await expect(screen.getByTestId('start-call-quiet')).toBeVisible()
    await expect(screen.getByTestId('join-call')).toBeVisible()
    await expectNoAxeViolations(fixtures.browser)
    await screen.getByTestId('start-call-quiet').click()

    await expect(screen.getByTestId('call-stage')).toBeVisible({
      timeout: 60_000
    })
    // The room holds the notification of MSC4075, never a ring
    await expect
      .poll(() => notificationTypesOf(roomId), { timeout: 30_000 })
      .toEqual(['notification'])
    // The conversation shows the call as a card, not as a missed call
    await expect(screen.getByTestId('notice-missedCall')).toHaveCount(0)
    await expect(screen.getByTestId('call-line')).toHaveCount(1, {
      timeout: 30_000
    })
  }
)
