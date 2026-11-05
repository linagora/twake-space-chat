import { afterEach, describe, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { bobJoinsTheCall } from './callBob'
import { signIn } from './flows'
import { createRoom, login } from './rooms'

type Fixtures = Parameters<Parameters<typeof test>[2]>[0]

// The button of the notification of a call (public/push-sw.js): a system
// notification cannot be clicked from a test, so this test leaves what the
// click leaves for the page it opens (DECISION.md D578).
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const clickedAnswer = (
  browser: Fixtures['browser'],
  roomId: string
): Promise<void> =>
  browser.evaluate(async id => {
    const cache = await caches.open('twake-chat.answer-call')
    await cache.put(
      '/answer-call',
      new Response(
        JSON.stringify({
          roomId: id,
          userId: '@alice:localhost',
          until: Date.now() + 120_000
        })
      )
    )
  }, roomId)

const HOMESERVER = 'http://127.0.0.1:8008'
const DECLINE = 'org.matrix.msc4310.rtc.decline'

/** The events of the room, newest first, of the types asked for. */
async function eventsOf(
  roomId: string,
  types: string[]
): Promise<{ type: string; sender: string; event_id: string }[]> {
  const token = await login('bob')
  const filter = encodeURIComponent(JSON.stringify({ types }))
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=10&filter=${filter}`,
    { headers: { Authorization: `Bearer ${token}` } }
  )
  const body = (await response.json()) as {
    chunk: { type: string; sender: string; event_id: string }[]
  }
  return body.chunk
}

describe('declining a call', () => {
  test(
    'tells the one who rang, from the ring of the page',
    { timeout: 300_000 },
    async fixtures => {
      const { app, screen } = fixtures
      const roomId = await createRoom(`Declined ${String(Date.now())}`, 'Hi')
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        await app.open('/')
        await signIn(fixtures, 'alice', { rings: true })
        await screen.getByTestId('decline-call').click({ timeout: 60_000 })
        await expect
          .poll(async () => (await eventsOf(roomId, [DECLINE])).length, {
            timeout: 30_000
          })
          .toBe(1)
        await expect(screen.getByTestId('incoming-call')).toHaveCount(0)
      } finally {
        bob.stop()
      }
    }
  )
})

describe('the button of the notification of a call', () => {
  test(
    'answers the call as the page opens, with no click on the page',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Notified ${stamp}`, 'Call me')
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        await app.open('/')
        // Rings are under test here: no « Do not disturb »
        await signIn(fixtures, 'alice', { rings: true })
        await clickedAnswer(browser, roomId)
        await app.open(`/rooms/${encodeURIComponent(roomId)}`)
        await expect(screen.getByTestId('call-stage')).toBeVisible({
          timeout: 60_000
        })
        await expect(screen.getByTestId('incoming-call')).toHaveCount(0)
      } finally {
        bob.stop()
      }
    }
  )

  test(
    'a link never answers: the microphone stays closed, the call rings',
    { timeout: 300_000 },
    async fixtures => {
      const { app, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Link ${stamp}`, 'Call me')
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        await app.open('/')
        await signIn(fixtures, 'alice', { rings: true })
        await app.open(`/rooms/${encodeURIComponent(roomId)}?call=answer`)
        await expect(screen.getByTestId('incoming-call')).toBeVisible({
          timeout: 60_000
        })
        await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      } finally {
        bob.stop()
      }
    }
  )

  test(
    'leaves the room as it is when the call is over',
    { timeout: 120_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`No call ${stamp}`, 'Nobody calls')
      await app.open('/')
      await signIn(fixtures)
      await clickedAnswer(browser, roomId)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await expect(screen.getByTestId('room-list')).toBeVisible({
        timeout: 30_000
      })
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    }
  )
})
