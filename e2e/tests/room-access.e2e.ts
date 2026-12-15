// Who can join an existing room and whether the room directory lists it, from
// « Edit » (DECISION.md D516): invitation only, on request or public, and
// « In directory », which can be turned off again. An encrypted room is never
// offered « Public » nor the directory.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, openRoomEdit, showRoomInfo, signIn } from './flows'
import { createRoom, login, readRoomState } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'

/** Whether the room is in the room directory of the homeserver. */
async function listedIn(roomId: string): Promise<unknown> {
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/directory/list/room/${encodeURIComponent(roomId)}`
  )
  return ((await response.json()) as { visibility?: string }).visibility
}

test('the owner makes a room public and listed, then takes it out of the directory', async ({
  app,
  browser,
  screen
}) => {
  const name = `Access ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello')
  await login('alice')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })

  // Public means listed too
  await expect(screen.getByTestId('edit-room-access-invite')).toBeChecked({
    timeout: 30_000
  })
  await expect(screen.getByTestId('edit-room-listed')).not.toBeChecked()
  await screen.getByTestId('edit-room-access-public').click()
  await expect(screen.getByTestId('edit-room-listed')).toBeChecked()
  await screen.getByTestId('edit-room-save').click()
  await expect
    .poll(() => readRoomState(roomId, 'm.room.join_rules', ''))
    .toEqual({ join_rule: 'public' })
  await expect.poll(() => listedIn(roomId)).toBe('public')

  // Taken out of the directory, still public
  await openRoomEdit({ screen })
  await expect(screen.getByTestId('edit-room-listed')).toBeChecked({
    timeout: 30_000
  })
  await screen.getByTestId('edit-room-listed').click()
  await screen.getByTestId('edit-room-save').click()
  await expect.poll(() => listedIn(roomId)).toBe('private')
  expect(await readRoomState(roomId, 'm.room.join_rules', '')).toEqual({
    join_rule: 'public'
  })

  // On request
  await openRoomEdit({ screen })
  await screen.getByTestId('edit-room-access-knock').click()
  await screen.getByTestId('edit-room-save').click()
  await expect
    .poll(() => readRoomState(roomId, 'm.room.join_rules', ''))
    .toEqual({ join_rule: 'knock' })
})

test('an encrypted room is never offered Public nor the directory', async ({
  app,
  browser,
  screen
}) => {
  const name = `Access encrypted ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { encrypted: true })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await showRoomInfo({ screen })
  await openRoomEdit({ screen })

  await expect(screen.getByTestId('edit-room-access-knock')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('edit-room-access-public')).toHaveCount(0)
  await expect(screen.getByTestId('edit-room-listed')).toHaveCount(0)
})
