// In a Broadcast (only moderators post), a plain member reads only: the
// members and « Assign roles » say « Read only », never « Member ». And a
// moderator who cannot set the canonical alias cannot list the room, so
// « In directory » is not offered to them while « Who can join » is.
// Written, not run here: the e2e suite runs at night (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, openRoomEdit, showRoomInfo, signIn } from './flows'
import {
  aliceBroadcastBobJoined,
  createRoom,
  inviteAs,
  login,
  putRoomState,
  readRoomState
} from './rooms'
import { registerPerson } from './worstCase'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('in a Broadcast a member is « Read only », in the members and in « Assign roles »', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Broadcast read only ${stamp}`
  const roomId = await aliceBroadcastBobJoined(name)
  // Invited, so that « Assign roles » lists a person whose role is fixed
  // (greyed, with its label) beside Bob
  const guest = await registerPerson('guest', `Guest ${stamp}`)
  await inviteAs(await login('alice'), roomId, guest.userId)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)

  const bob = screen.getByTestId('member').filter({ hasText: '@bob:localhost' })
  await expect(bob).toContainText('Read only', { timeout: 30_000 })
  await expect(bob).not.toContainText('Member')

  await openRoomEdit(fixtures, { toPermissions: true })
  await screen.getByTestId('permissions-add').click()
  const dialog = screen.getByTestId('assign-roles')
  const invited = dialog
    .getByTestId('assign-option')
    .filter({ hasText: `Guest ${stamp}` })
  await expect(invited).toContainText('Read only', { timeout: 30_000 })
  await expect(invited).not.toContainText('Member')
})

test('a moderator who cannot set the canonical alias is not offered « In directory », but « Who can join »', async fixtures => {
  const { screen } = fixtures
  const name = `No listing ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello')
  // Bob moderates; listing the room needs the level of the canonical alias
  const alice = await login('alice')
  const levels = (await readRoomState(roomId, 'm.room.power_levels', '')) ?? {}
  await putRoomState(alice, roomId, 'm.room.power_levels', '', {
    ...levels,
    users: {
      ...(levels.users as Record<string, number> | undefined),
      '@bob:localhost': 50
    },
    events: {
      ...(levels.events as Record<string, number> | undefined),
      'm.room.canonical_alias': 100
    }
  })
  await signIn(fixtures, 'bob')
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)
  await openRoomEdit(fixtures)

  await expect(screen.getByTestId('edit-room-access-invite')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('edit-room-listed')).toHaveCount(0)
})
