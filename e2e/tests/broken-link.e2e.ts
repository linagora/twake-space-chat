// Issue #1446: a link whose escapes cannot be decoded, sent by any member of
// a room, took the app of every reader to its crash screen, again after a
// reload. It is a plain web link now, the conversation stays usable, and the
// address of such a link opens no crash screen either.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSays, createRoom, login } from './rooms'

const HOMESERVER = 'http://127.0.0.1:8008'
const APP = process.env.E2E_APP_URL ?? 'http://127.0.0.1:3100'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

let sequence = 0
/** Bob sends `<a href>` as the formatted body, as any other client can. */
async function bobSendsLink(
  roomId: string,
  text: string,
  href: string
): Promise<void> {
  sequence += 1
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/broken${String(Date.now())}${String(sequence)}`,
    {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${await login('bob')}`
      },
      body: JSON.stringify({
        msgtype: 'm.text',
        body: text,
        format: 'org.matrix.custom.html',
        formatted_body: `<a href="${href}">${text}</a>`
      })
    }
  )
  if (!response.ok) throw new Error(`send ${String(response.status)}`)
}

test('a link with a broken escape is a plain link, and the room stays usable after a reload', async ({
  app,
  browser,
  screen
}) => {
  const name = `Broken link ${String(Date.now())}`
  const roomId = await createRoom(name, 'before the links')
  await bobSendsLink(roomId, 'to a person', 'https://matrix.to/#/%40%E0')
  await bobSendsLink(roomId, 'to a room', 'https://matrix.to/#/%21%E0')
  await bobSendsLink(roomId, 'to a room here', `${APP}/rooms/%E0`)
  await bobSays(roomId, 'after the links')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  for (const [text, href] of [
    ['to a person', 'https://matrix.to/#/%40%E0'],
    ['to a room', 'https://matrix.to/#/%21%E0'],
    ['to a room here', `${APP}/rooms/%E0`]
  ] as const) {
    const link = screen.getByRole('link', { name: text })
    await expect(link).toBeVisible({ timeout: 30_000 })
    await expect(link).toHaveAttribute('href', href)
  }
  await expect(screen.getByText('after the links')).toBeVisible()
  await expect(screen.getByTestId('crash-screen')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toBeVisible()

  // The room is still open after a reload: it crashed again before
  await browser.reload()
  await expect(screen.getByText('after the links')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByRole('link', { name: 'to a person' })).toBeVisible()
  await expect(screen.getByTestId('crash-screen')).toHaveCount(0)
})

test('the address of a room with a broken escape opens no crash screen', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await browser.goto('/rooms/%E0')

  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('crash-screen')).toHaveCount(0)
})
