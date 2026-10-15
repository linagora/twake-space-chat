// Moderating the members of a room as the Flutter Twake Chat: ban with a
// reason and unban, read-only members, transfer of ownership (below room v12).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import {
  bobBansAlice,
  bobKicksAlice,
  bobRoomAliceJoined,
  bobRoomAliceReadOnly,
  createRoom
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('an owner bans a member with a reason, then lifts the ban', async fixtures => {
  const { screen } = fixtures
  const name = `Ban ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)

  const panel = screen.getByTestId('info-panel')
  const bob = panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  await bob.getByTestId('member-menu').click()
  await screen.getByTestId('member-ban').click()
  await screen.getByTestId('reason').fill('Off topic')
  await screen.getByTestId('confirm').click()

  const banned = panel
    .getByTestId('banned-member')
    .filter({ hasText: '@bob:localhost' })
  await expect(banned).toBeVisible({ timeout: 30_000 })
  await expect(bob).toHaveCount(0)

  await banned.getByRole('button', { name: /^Unban/ }).click()
  await expect(banned).toHaveCount(0, { timeout: 30_000 })
})

test('an owner makes a member read-only, then lets them post again', async fixtures => {
  const { screen } = fixtures
  const name = `Read only ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)

  const panel = screen.getByTestId('info-panel')
  const bob = panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  await bob.getByTestId('member-menu').click()
  await screen.getByTestId('member-read-only').click()
  await expect(bob).toContainText('Read-only', { timeout: 30_000 })

  await bob.getByTestId('member-menu').click()
  await expect(screen.getByTestId('member-read-only')).toHaveText(
    'Allow to post'
  )
  await screen.getByTestId('member-read-only').click()
  await expect(bob).not.toContainText('Read-only', { timeout: 30_000 })
})

test('the owner of a room below v12 hands it over to a member', async fixtures => {
  const { screen } = fixtures
  const name = `Transfer ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '10' })
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)

  const panel = screen.getByTestId('info-panel')
  const bob = panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  const alice = panel
    .getByTestId('member')
    .filter({ hasText: '@alice:localhost' })
  await bob.getByTestId('member-menu').click()
  await screen.getByTestId('member-transfer').click()
  await screen.getByTestId('confirm').click()

  await expect(bob).toContainText('Owner', { timeout: 30_000 })
  await expect(alice).toContainText('Moderator', { timeout: 30_000 })
  // Alice is no longer the owner: nothing to hand over
  await expect(bob.getByTestId('member-menu')).toHaveCount(0)
})

test('a room v12 has no transfer of ownership: its creators cannot be demoted', async fixtures => {
  const { screen } = fixtures
  const name = `No transfer ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '12' })
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)

  const panel = screen.getByTestId('info-panel')
  const bob = panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  await bob.getByTestId('member-menu').click()
  await expect(screen.getByTestId('member-ban')).toBeVisible()
  await expect(screen.getByTestId('member-transfer')).toHaveCount(0)
})

test('the creator of a room v12 makes a member moderator from the members list, then a member again', async fixtures => {
  const { screen } = fixtures
  const name = `Role ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '12' })
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)

  const panel = screen.getByTestId('info-panel')
  const bob = panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  await bob.getByTestId('member-menu').click()
  await screen.getByTestId('member-make-moderator').click()
  await expect(bob).toContainText('Moderator', { timeout: 30_000 })

  await bob.getByTestId('member-menu').click()
  await expect(screen.getByTestId('member-make-moderator')).toHaveCount(0)
  await screen.getByTestId('member-make-member').click()
  await expect(bob).not.toContainText('Moderator', { timeout: 30_000 })
  // A member again: the menu offers moderator back
  await bob.getByTestId('member-menu').click()
  await expect(screen.getByTestId('member-make-moderator')).toBeVisible()
})

test('a member removed from the room they read no longer sees it', async fixtures => {
  const { screen } = fixtures
  const name = `Removed ${String(Date.now())}`
  const roomId = await bobRoomAliceJoined(name)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })

  await bobKicksAlice(roomId)

  // Gone from the list, and from the screen: no message, nothing to write in
  await expect(screen.getByTestId('room-unavailable')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('message')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toHaveCount(0)
  await expect(screen.getByTestId('cannot-post')).toHaveCount(0)
  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toHaveCount(0)
})

test('the info of a room the user was removed from says so', async fixtures => {
  const { screen } = fixtures
  const name = `Removed info ${String(Date.now())}`
  const roomId = await bobRoomAliceJoined(name)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)
  const panel = screen.getByTestId('info-panel')
  await expect(panel.getByTestId('info-tab-members')).toBeVisible({
    timeout: 30_000
  })

  await bobKicksAlice(roomId)

  await expect(panel).toContainText('you are not in it', { timeout: 30_000 })
  await expect(panel.getByTestId('info-tab-members')).toHaveCount(0)
})

test('a member banned while the room is open is told so, and not offered to join', async fixtures => {
  const { screen } = fixtures
  const name = `Banned ${String(Date.now())}`
  const roomId = await bobRoomAliceJoined(name)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })

  await bobBansAlice(roomId, 'Off topic')

  const banned = screen.getByTestId('room-banned')
  await expect(banned).toContainText('banned you from this room', {
    timeout: 30_000
  })
  await expect(banned).toContainText('Reason: Off topic')
  // The name of the room, not a wait; nothing to join
  await expect(screen.getByRole('heading', { name })).toBeVisible()
  await expect(screen.getByTestId('room-unavailable')).toHaveCount(0)
  await expect(screen.getByRole('button', { name: 'Try to join' })).toHaveCount(
    0
  )
})

test('an empty room does not invite a read-only member to write', async fixtures => {
  const { screen } = fixtures
  const name = `Read only empty ${String(Date.now())}`
  await bobRoomAliceReadOnly(name)
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await expect(screen.getByTestId('cannot-post')).toBeVisible({
    timeout: 30_000
  })
  // About her alone: the room itself is not moderators-only
  // The composer stays, disabled, its hint saying why
  await expect(
    screen.getByTestId('cannot-post').getByTestId('composer-input')
  ).toHaveAttribute(
    'placeholder',
    'You can read this conversation but not post in it.'
  )
  const empty = screen.getByTestId('empty-conversation')
  await expect(empty).toContainText('No message yet')
  await expect(empty).not.toContainText('Send a message')
  await expect(screen.getByTestId('composer-input')).toBeDisabled()
})

test('« Make owner » asks first, and says what it does in the room', async fixtures => {
  const { screen } = fixtures
  const name = `Make owner ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '12' })
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)

  const panel = screen.getByTestId('info-panel')
  const bob = panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  await bob.getByTestId('member-menu').click()
  await screen.getByTestId('member-make-admin').click()
  // Alice created the room (v12): she keeps the upper hand
  const dialog = screen.getByRole('dialog')
  await expect(dialog).toContainText('you keep the upper hand')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(bob).not.toContainText('Owner')

  await bob.getByTestId('member-menu').click()
  await screen.getByTestId('member-make-admin').click()
  await screen.getByTestId('confirm').click()
  await expect(bob).toContainText('Owner', { timeout: 30_000 })
})
