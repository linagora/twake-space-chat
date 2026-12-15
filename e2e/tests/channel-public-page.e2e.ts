// The owner of a channel opts in to its public web page (DECISION.md D178):
// the switch is offered only for a clear room whose history anyone reads and
// that anyone may join (D388), and the link of the page shows only once it is
// on. The page and the room directory go together.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, openRoomEdit, showRoomInfo, signIn } from './flows'
import { createRoom, login, putRoomState, readRoomState } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
const STATE = 'app.twake.chat.public_page'

/** Whether the room is in the room directory of the homeserver. */
async function listedIn(roomId: string): Promise<unknown> {
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/directory/list/room/${encodeURIComponent(roomId)}`
  )
  return ((await response.json()) as { visibility?: string }).visibility
}

test('the owner turns the public page on and off: the link follows the switch', async ({
  app,
  browser,
  screen
}) => {
  const name = `Public page ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello web')
  const alice = await login('alice')
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        `window.HOMESERVER_URL = '${HOMESERVER}'`,
        `window.PUBLIC_PAGES_URL = 'https://pages.twake.test'`
      ].join('\n')
    })
  )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // History kept to the members: no page, no switch, no link
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('info-public-link')).toHaveCount(0)
  await openRoomEdit({ screen })
  await expect(screen.getByTestId('channel-public-page')).toHaveCount(0)
  await screen.getByTestId('edit-room-back').click()
  await screen.getByTestId('info-back').click()

  // Anyone reads the history of a room on invitation: still no switch (D388)
  await putRoomState(alice, roomId, 'm.room.history_visibility', '', {
    history_visibility: 'world_readable'
  })
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('info-public-link')).toHaveCount(0)
  await openRoomEdit({ screen })
  await expect(screen.getByTestId('channel-public-page')).toHaveCount(0)
  await screen.getByTestId('edit-room-back').click()
  await screen.getByTestId('info-back').click()

  // Anyone may join it too: the switch is offered, off, without a link
  await putRoomState(alice, roomId, 'm.room.join_rules', '', {
    join_rule: 'public'
  })
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })
  const page = screen.getByTestId('channel-public-page')
  await expect(page).not.toBeChecked({ timeout: 30_000 })
  await expect(screen.getByTestId('info-public-link')).toHaveCount(0)

  // On: the state event, the room in the directory, the warning, and the link
  await page.click()
  await expect(page).toBeChecked()
  await expect(screen.getByTestId('edit-room')).toContainText(
    'search engines can index them'
  )
  await expect
    .poll(() => readRoomState(roomId, STATE, ''))
    .toEqual({
      enabled: true
    })
  expect(await listedIn(roomId)).toBe('public')
  await screen.getByTestId('edit-room-back').click()
  await screen.getByTestId('info-more').click()
  await expect(screen.getByTestId('info-public-link')).toBeVisible({
    timeout: 30_000
  })
  await browser.keyboard.press('Escape')
  await expectNoAxeViolations(browser)

  // Off again: the room leaves the directory, and the link goes
  await screen.getByTestId('info-edit').click()
  await page.click()
  await expect
    .poll(() => readRoomState(roomId, STATE, ''))
    .toEqual({
      enabled: false
    })
  await expect.poll(() => listedIn(roomId)).toBe('private')
  await screen.getByTestId('edit-room-back').click()
  await expect(screen.getByTestId('info-public-link')).toHaveCount(0, {
    timeout: 30_000
  })
})

test('a direct encrypted chat never offers the switch, whatever its history', async ({
  app,
  browser,
  screen
}) => {
  const name = `Public direct ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello', [], { encrypted: true })
  const alice = await login('alice')
  await putRoomState(alice, roomId, 'm.room.history_visibility', '', {
    history_visibility: 'world_readable'
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('info-panel')).toBeVisible()
  // Its one « Edit » opens the settings where the switch would be
  await screen.getByTestId('info-edit').click()
  await expect(screen.getByTestId('edit-room')).toBeVisible()
  await expect(screen.getByTestId('channel-public-page')).toHaveCount(0)
})
