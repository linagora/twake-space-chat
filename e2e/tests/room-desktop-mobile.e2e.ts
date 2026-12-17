// « Advanced settings » of a room, lot D (Clément, 2026-11-20, after Slack):
// « Desktop notifications » and « Mobile notifications », above « Follow
// every thread » and « Badge every new message », both on by default.
// Desktop off: `desktop: false` in the room's entry of the global account
// data `app.twake.chat.room_notification_prefs`. Mobile off: the user
// override push rule `app.twake.chat.push_off.<roomId>` (event_match
// room_id, actions []), which leaves the level of the room as it was. The
// Mobile switch reads that rule: a change made on another device shows live.
//
// Written, never run by hand: the e2e run nightly on main (D616).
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

/** The rule that silences the phone for the room, null when absent. */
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
    // Above the two switches of before, in this order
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

    // Desktop off, from the keyboard: kept for this room in the account data
    await desktop.focus()
    await browser.keyboard.press('Space')
    await expect(desktop).not.toBeChecked()
    await expect
      .poll(() => savedPrefs(token), { timeout: 15_000 })
      .toMatchObject({ rooms: { [roomId]: { desktop: false } } })

    // Mobile off: the server holds a silent override rule on the room
    await mobile.click()
    await expect(mobile).not.toBeChecked()
    await expect
      .poll(() => pushOffRule(token, roomId), { timeout: 15_000 })
      .toMatchObject({
        actions: [],
        conditions: [{ kind: 'event_match', key: 'room_id', pattern: roomId }]
      })
    await expect(desktop).not.toBeChecked()

    // The level of the room is unchanged by that rule
    await browser.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await screen.getByTestId('info-more').click()
    await expect(
      screen.getByRole('menuitemradio', { name: /Every message/ })
    ).toHaveAttribute('aria-checked', 'true')
    await screen.getByRole('menuitem', { name: /Advanced settings/ }).click()
    await expect(dialog).toBeVisible()

    // Another device turns Mobile back on: the switch follows
    await fetch(ruleUrl(roomId), {
      method: 'DELETE',
      headers: { authorization: `Bearer ${token}` }
    })
    await expect(mobile).toBeChecked({ timeout: 30_000 })

    // Mobile off then on here: the rule is deleted again
    await mobile.click()
    await expect
      .poll(() => pushOffRule(token, roomId), { timeout: 15_000 })
      .not.toBeNull()
    await mobile.click()
    await expect(mobile).toBeChecked()
    await expect
      .poll(() => pushOffRule(token, roomId), { timeout: 15_000 })
      .toBeNull()

    // Desktop back on: no `desktop` key left, nor the room in the map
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
    // Global to the account, they outlive the test: back to nothing set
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
