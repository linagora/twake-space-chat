// Do not disturb is seen by the others as a moon on the presence dot
// (Clément, 2026-12-04; D652): the bell turns the master rule on, the app
// publishes presence `unavailable` and the profile field
// `app.twake.chat.do_not_disturb` (MSC4133), and a person who shares a room
// with them sees `data-state="dnd"` on their avatar.
//
// Erin is the only account that switches the master rule (docs/e2e.md): she
// turns it on in the browser, alice then looks at her in the same browser
// (one browser per test), within the 30 s Synapse keeps an away presence.
import { afterEach, describe, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signedIn } from './flows'
import { login, setsDoNotDisturb } from './rooms'

const HOMESERVER = 'http://127.0.0.1:8008'
const FIELD = 'app.twake.chat.do_not_disturb'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

async function api(
  method: string,
  path: string,
  token: string,
  body?: unknown
): Promise<Response> {
  return fetch(HOMESERVER + path, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`
    },
    body: body === undefined ? undefined : JSON.stringify(body)
  })
}

/** A room of alice and erin where erin wrote: her avatar shows on her message. */
async function roomOfAliceAndErin(name: string, text: string): Promise<void> {
  const alice = await login('alice')
  const erin = await login('erin')
  const created = (await (
    await api('POST', '/_matrix/client/v3/createRoom', alice, {
      name,
      invite: ['@erin:localhost']
    })
  ).json()) as { room_id: string }
  const roomId = encodeURIComponent(created.room_id)
  await api('POST', `/_matrix/client/v3/join/${roomId}`, erin, {})
  await api(
    'PUT',
    `/_matrix/client/v3/rooms/${roomId}/send/m.room.message/dnd${String(Date.now())}`,
    erin,
    { msgtype: 'm.text', body: text }
  )
}

describe('do not disturb, seen by the others', { serial: true }, () => {
  test('erin turns Do not disturb on with the bell: alice sees a moon on her avatar', async ({
    app,
    browser,
    screen
  }) => {
    const stamp = String(Date.now())
    const name = `Moon ${stamp}`
    await setsDoNotDisturb('erin', false)
    try {
      await roomOfAliceAndErin(name, `Hello ${stamp}`)

      // Erin, in her browser
      await signedIn({ app, browser, screen }, 'erin')
      const bell = screen.getByTestId('nav-dnd')
      await expect(bell).toHaveAttribute('aria-pressed', 'false', {
        timeout: 30_000
      })
      await bell.click()
      await expect(bell).toHaveAttribute('aria-pressed', 'true')

      // What the others read: presence away and the profile field
      const alice = await login('alice')
      await expect
        .poll(
          async () => {
            const response = await api(
              'GET',
              `/_matrix/client/v3/profile/${encodeURIComponent('@erin:localhost')}/${FIELD}`,
              alice
            )
            return response.ok
              ? ((await response.json()) as Record<string, unknown>)[FIELD]
              : null
          },
          { timeout: 30_000 }
        )
        .toBe(true)

      // Alice, as the next person to open the room (same browser: erin's
      // session is closed, her presence stays away for a while)
      await browser.evaluate(async () => {
        localStorage.clear()
        sessionStorage.clear()
        for (const db of await indexedDB.databases()) {
          if (db.name) indexedDB.deleteDatabase(db.name)
        }
      })
      await signedIn({ app, browser, screen }, 'alice')
      await openRoom({ screen }, name)
      const message = screen
        .getByTestId('message')
        .filter({ hasText: `Hello ${stamp}` })
      await expect(message.getByTestId('presence-dot')).toHaveAttribute(
        'data-state',
        'dnd',
        { timeout: 30_000 }
      )
    } finally {
      await setsDoNotDisturb('erin', false)
    }
  })
})
