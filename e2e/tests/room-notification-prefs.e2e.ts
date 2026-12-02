// « Advanced settings » of a room (Clément, 2026-11-20, after Slack): the
// « … » menu of the room info opens a dialog with « Follow every thread » and
// « Badge every new message ». Follow every thread on: a reply in a thread
// the user never wrote in counts as followed, so its window folds at the
// bottom right with its count, in whatever room the user is (D692). The
// choice is kept in the global account data
// `app.twake.chat.room_notification_prefs`.
//
// Written, never run by hand: the e2e run nightly on main (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { bobRoomAliceJoined, bobSays, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
const PREFS_URL = `${HOMESERVER}/_matrix/client/v3/user/${encodeURIComponent(
  '@alice:localhost'
)}/account_data/app.twake.chat.room_notification_prefs`

async function savedPrefs(token: string): Promise<unknown> {
  const response = await fetch(PREFS_URL, {
    headers: { authorization: `Bearer ${token}` }
  })
  return response.ok ? response.json() : null
}

test('a room that follows every thread folds the window of a thread I never wrote in', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const room = `Follow all ${stamp}`
  const other = `Follow all elsewhere ${stamp}`
  const reply = `A reply for all ${stamp}`
  const roomId = await bobRoomAliceJoined(room)
  await bobRoomAliceJoined(other)
  // A thread of Bob alone, its root without a reply yet: Alice never writes
  // in it
  const rootId = await bobSays(roomId, `Root for all ${stamp}`)
  const token = await login('alice')

  try {
    await signIn(fixtures)
    await openRoom(fixtures, room)
    await showRoomInfo(fixtures)
    await screen.getByTestId('info-more').click({ timeout: 30_000 })
    await screen.getByRole('menuitem', { name: /Advanced settings/ }).click()

    const dialog = screen.getByRole('dialog', { name: 'Advanced settings' })
    await expect(dialog).toBeVisible()
    await expect(
      dialog.getByText('Get notified about every new thread and its replies.')
    ).toBeVisible()
    await expect(
      dialog.getByText('Show a badge on the room for every new message.')
    ).toBeVisible()
    const follow = dialog.getByRole('switch', { name: 'Follow every thread' })
    await expect(follow).not.toBeChecked()
    await expect(
      dialog.getByRole('switch', { name: 'Badge every new message' })
    ).not.toBeChecked()

    // The last row keeps 24 px down to the paper (0 px before, Clément,
    // 2026-12-02); polled, the dialog is still opening
    await expect
      .poll(
        () =>
          fixtures.browser.evaluate(() => {
            const row = document
              .querySelector('[data-testid="room-badge-every-message"]')
              ?.closest('label')
            const paper = row?.closest('[role="dialog"]')
            return paper && row
              ? paper.getBoundingClientRect().bottom -
                  row.getBoundingClientRect().bottom
              : null
          }),
        { timeout: 5_000 }
      )
      .toBeGreaterThanOrEqual(23.5)

    await follow.click()
    await expect(follow).toBeChecked()
    // Kept for this room only, in the account data
    await expect
      .poll(() => savedPrefs(token), { timeout: 15_000 })
      .toMatchObject({ rooms: { [roomId]: { follow_all_threads: true } } })
    await fixtures.browser.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)

    // In another room, a reply in that thread folds its window, with its count
    await openRoom(fixtures, other)
    await bobSays(roomId, reply, rootId)
    const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
    await expect(threadWindow).toHaveAttribute('data-minimized', 'true', {
      timeout: 30_000
    })
    await expect(threadWindow.getByText('1', { exact: true })).toBeVisible()
  } finally {
    // The account data is global and outlives the test: back to nothing set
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
