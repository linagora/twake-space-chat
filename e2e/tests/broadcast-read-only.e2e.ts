// In a Broadcast (only moderators post), a plain member reads only: the
// members and the profile say « Read only », never « Member ». And a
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
  findRoomId,
  login,
  putRoomState,
  readRoomState
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('in a Broadcast a member is « Read only », in the members and in his profile', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Broadcast read only ${stamp}`
  await aliceBroadcastBobJoined(name)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)

  const bob = screen.getByTestId('member').filter({ hasText: '@bob:localhost' })
  await expect(bob).toContainText('Read only', { timeout: 30_000 })
  await expect(bob).not.toContainText('Member')

  // His profile, from the members, says the same in its « Role » row
  await bob.click()
  const panel = screen.getByTestId('profile-panel')
  await expect(panel).toContainText('Role')
  await expect(panel).toContainText('Read only')
  await expect(panel).not.toContainText('Member')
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

// D896: open access ("Anyone can follow") no longer turns the public page on
test('a Broadcast made open has no public page: no link, its switch off, « In directory » free', async fixtures => {
  const { screen } = fixtures
  const name = `Open no page ${String(Date.now())}`
  await signIn(fixtures, 'alice')

  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-page').click()
  await screen.getByTestId('create-name').fill(name)
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByTestId('create-submit')).toHaveCount(0, {
    timeout: 30_000
  })
  const roomId = await findRoomId(name)
  await fixtures.app.open(`/rooms/${encodeURIComponent(roomId)}`)

  await showRoomInfo(fixtures)
  await expect(screen.getByTestId('info-back')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('page-link')).toHaveCount(0)
  await expect(screen.getByTestId('info-public-link')).toHaveCount(0)

  await openRoomEdit(fixtures)
  const pageSwitch = screen.getByTestId('channel-public-page')
  await expect(pageSwitch).toBeVisible({ timeout: 30_000 })
  await expect(pageSwitch).not.toBeChecked()
  const listed = screen.getByTestId('edit-room-listed')
  await expect(listed).toBeVisible()
  await expect(listed).toBeEnabled()
})
