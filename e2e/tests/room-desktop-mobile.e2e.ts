import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { bobRoomAliceJoined, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
const PREFS_URL = `${HOMESERVER}/_matrix/client/v3/user/${encodeURIComponent(
  '@alice:localhost'
)}/account_data/app.twake.chat.room_notification_prefs`

const ruleUrl = (roomId: string): string =>
  `${HOMESERVER}/_matrix/client/v3/pushrules/global/override/${encodeURIComponent(
    `app.twake.chat.push_off.${roomId}`
  )}`

async function savedPrefs(token: string): Promise<unknown> {
  const response = await fetch(PREFS_URL, {
    headers: { authorization: `Bearer ${token}` }
  })
  return response.ok ? response.json() : null
}

async function pushOffRule(token: string, roomId: string): Promise<unknown> {
  const response = await fetch(ruleUrl(roomId), {
    headers: { authorization: `Bearer ${token}` }
  })
  return response.ok ? response.json() : null
}

test('Desktop and Mobile notifications of a room: on by default, saved off, and back on', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Devices ${stamp}`
  const roomId = await bobRoomAliceJoined(room)
  const token = await login('alice')

  try {
    await signIn({ app, browser, screen })
    await openRoom({ screen }, room)
    await showRoomInfo({ screen })
    await screen.getByTestId('info-more').click({ timeout: 30_000 })
    await screen.getByRole('menuitem', { name: /Advanced settings/ }).click()

    const dialog = screen.getByRole('dialog', { name: 'Advanced settings' })
    await expect(dialog).toBeVisible()
    const desktop = dialog.getByRole('switch', {
      name: 'Desktop notifications'
    })
    const mobile = dialog.getByRole('switch', { name: 'Mobile notifications' })
    const switches = dialog.getByRole('switch')
    await expect(switches).toHaveCount(5)
    await expect(switches.nth(0)).toHaveAccessibleName('Suppress @room')
    await expect(switches.nth(1)).toHaveAccessibleName('Desktop notifications')
    await expect(switches.nth(2)).toHaveAccessibleName('Mobile notifications')
    await expect(switches.nth(3)).toHaveAccessibleName('Follow every thread')
    await expect(switches.nth(4)).toHaveAccessibleName(
      'Badge every new message'
    )
    await expect(
      dialog.getByText(/You.ll see a banner when new messages come in\./)
    ).toBeVisible()
    await expect(
      dialog.getByText('Your phone gets notifications about new messages.')
    ).toBeVisible()
    await expect(desktop).toBeChecked()
    await expect(mobile).toBeChecked()

    await desktop.focus()
    await browser.keyboard.press('Space')
    await expect(desktop).not.toBeChecked()
    await expect
      .poll(() => savedPrefs(token), { timeout: 15_000 })
      .toMatchObject({ rooms: { [roomId]: { desktop: false } } })

    await mobile.click()
    await expect(mobile).not.toBeChecked()
    await expect
      .poll(() => pushOffRule(token, roomId), { timeout: 15_000 })
      .toMatchObject({
        actions: [],
        conditions: [{ kind: 'event_match', key: 'room_id', pattern: roomId }]
      })
    await expect(desktop).not.toBeChecked()

    await browser.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await screen.getByTestId('info-more').click()
    await expect(
      screen.getByRole('menuitemradio', { name: /Every message/ })
    ).toHaveAttribute('aria-checked', 'true')
    await screen.getByRole('menuitem', { name: /Advanced settings/ }).click()
    await expect(dialog).toBeVisible()

    await fetch(ruleUrl(roomId), {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token}` }
    })
    await expect(mobile).toBeChecked({ timeout: 30_000 })

    await mobile.click()
    await expect
      .poll(() => pushOffRule(token, roomId), { timeout: 15_000 })
      .not.toBeNull()
    await mobile.click()
    await expect(mobile).toBeChecked()
    await expect
      .poll(() => pushOffRule(token, roomId), { timeout: 15_000 })
      .toBeNull()

    await desktop.click()
    await expect(desktop).toBeChecked()
    await expect
      .poll(
        async () =>
          (
            (await savedPrefs(token)) as {
              rooms?: Record<string, unknown>
            } | null
          )?.rooms?.[roomId] ?? null,
        { timeout: 15_000 }
      )
      .toBeNull()
  } finally {
    await fetch(ruleUrl(roomId), {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token}` }
    })
    await fetch(PREFS_URL, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ rooms: {} })
    })
  }
})
