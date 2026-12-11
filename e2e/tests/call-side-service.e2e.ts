// The account of the side service is invited when a call starts (Clément,
// 2026-12-10): Meet announces recordings, transcripts and summaries to the
// twake-chat-side-service, which posts their link in the call thread as its own
// account, and only where it is a member. Bob stands for that account, named
// in `side_service.user_id` of the well-known. Alice starts a call in a room:
// Bob is invited, once. Written for the nightly run (D616): never run on a
// pull request, by hand or locally.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signedIn } from './flows'
import { createRoom, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
const WELL_KNOWN = `${HOMESERVER}/.well-known/matrix/client`
const SIDE_SERVICE = '@bob:localhost'
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type'
}

async function membershipOf(roomId: string): Promise<unknown> {
  const token = await login('alice')
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/state/m.room.member/${encodeURIComponent(SIDE_SERVICE)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  )
  return ((await response.json()) as { membership?: unknown }).membership
}

test(
  'starting a call invites the account of the side service to the room',
  { timeout: 300_000 },
  async fixtures => {
    const { app, browser, screen } = fixtures
    const wellKnown = (await (await fetch(WELL_KNOWN)).json()) as Record<
      string,
      Record<string, unknown>
    >
    await browser.route(WELL_KNOWN, route =>
      route.fulfill({
        status: 200,
        headers: cors,
        json: {
          ...wellKnown,
          'app.twake.chat': {
            ...wellKnown['app.twake.chat'],
            side_service: {
              ...(wellKnown['app.twake.chat']?.side_service as object),
              user_id: SIDE_SERVICE
            }
          }
        }
      })
    )
    const roomId = await createRoom(
      `Side service ${String(Date.now())}`,
      'Recordings go to the thread'
    )
    await signedIn(fixtures)
    await app.open(`/rooms/${encodeURIComponent(roomId)}`)

    // Nothing before the call
    expect(await membershipOf(roomId)).not.toBe('invite')

    await screen.getByTestId('start-call').click({ timeout: 60_000 })
    await screen.getByTestId('join-call').click()
    await expect(screen.getByTestId('call-stage')).toBeVisible({
      timeout: 60_000
    })

    // Invited (or joined at once: another test runs bob in the app)
    await expect
      .poll(
        async () =>
          ['invite', 'join'].includes(String(await membershipOf(roomId))),
        {
          timeout: 30_000
        }
      )
      .toBe(true)
    // It is no person of the conversation: no line « invited » in the history
    await expect(
      screen.getByTestId('room-line').filter({ hasText: SIDE_SERVICE })
    ).toHaveCount(0)
  }
)
