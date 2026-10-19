// Moderating the members of a room as the Flutter Twake Chat: ban with a
// reason and unban, read-only members, transfer of ownership (below room v12).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, openRoomEdit, showRoomInfo, signIn } from './flows'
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

test('an owner makes a member read-only from the permissions, then lets them post again', async fixtures => {
  const { screen } = fixtures
  const name = `Read only ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)
  await openRoomEdit(fixtures, { toPermissions: true })

  const bob = screen
    .getByTestId('permission-row')
    .filter({ hasText: '@bob:localhost' })
  await bob.getByTestId('role-select').click()
  await screen.getByTestId('role-readOnly').click()
  await expect(bob).toContainText('Read only', { timeout: 30_000 })

  await bob.getByTestId('role-select').click()
  await screen.getByTestId('role-member').click()
  await expect(bob).not.toContainText('Read only', { timeout: 30_000 })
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

test('the creator of a room v12 makes a member moderator from the permissions, never from the members list', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Role ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '12' })
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)

  // The members list holds no action on roles
  const panel = screen.getByTestId('info-panel')
  const listed = panel
    .getByTestId('member')
    .filter({ hasText: '@bob:localhost' })
  await listed.getByTestId('member-menu').click()
  await expect(screen.getByTestId('member-ban')).toBeVisible()
  await expect(screen.getByTestId('member-make-moderator')).toHaveCount(0)
  await expect(screen.getByTestId('member-read-only')).toHaveCount(0)
  await browser.keyboard.press('Escape')

  await openRoomEdit(fixtures, { toPermissions: true })
  const bob = screen
    .getByTestId('permission-row')
    .filter({ hasText: '@bob:localhost' })
  await bob.getByTestId('role-select').click()
  await screen.getByTestId('role-moderator').click()
  await expect(bob).toContainText('Moderator', { timeout: 30_000 })
  await bob.getByTestId('role-select').click()
  await screen.getByTestId('role-member').click()
  await expect(bob).not.toContainText('Moderator', { timeout: 30_000 })
})

test('« Assign roles » picks members, then a role whose rights are the room thresholds', async fixtures => {
  const { screen } = fixtures
  const name = `Assign ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '12' })
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)
  await openRoomEdit(fixtures, { toPermissions: true })

  await screen.getByTestId('permissions-add').click()
  const dialog = screen.getByTestId('assign-roles')
  await dialog.getByRole('checkbox').first().check()
  await dialog.getByTestId('assign-next').click()
  await screen.getByTestId('assign-moderator').check()
  await dialog
    .getByRole('button', { name: 'What the role Moderator can do' })
    .click()
  await expect(
    dialog.getByRole('switch', { name: 'Remove a member' })
  ).toBeChecked()
  await dialog.getByTestId('assign-done').click()
  await expect(dialog).toHaveCount(0, { timeout: 30_000 })
  await expect(
    screen.getByTestId('permission-row').filter({ hasText: '@bob:localhost' })
  ).toContainText('Moderator', { timeout: 30_000 })
})

test('a delete button shows on a member row on hover and removes them after a confirmation', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Hover remove ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)

  const panel = screen.getByTestId('info-panel')
  const bob = panel.getByTestId('member').filter({ hasText: '@bob:localhost' })
  const opacity = (): Promise<string> =>
    browser.evaluate(() => {
      const row = [...document.querySelectorAll('[data-testid="member"]')].find(
        each => each.textContent.includes('@bob:localhost')
      )
      const remove = row?.querySelector('[data-testid="member-remove"]')
      return remove?.parentElement
        ? getComputedStyle(remove.parentElement).opacity
        : 'missing'
    })
  await bob.hover()
  await expect.poll(opacity).toBe('1')
  await bob.getByTestId('member-remove').click()
  await screen.getByTestId('confirm').click()
  await expect(bob).toHaveCount(0, { timeout: 30_000 })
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

test('« Admin » asks first, and says what it does in the room', async fixtures => {
  const { screen } = fixtures
  const name = `Make admin ${String(Date.now())}`
  await createRoom(name, 'Hello', [], { roomVersion: '12' })
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)
  await openRoomEdit(fixtures, { toPermissions: true })

  const bob = screen
    .getByTestId('permission-row')
    .filter({ hasText: '@bob:localhost' })
  await bob.getByTestId('role-select').click()
  await screen.getByTestId('role-admin').click()
  // Alice created the room (v12): she keeps the upper hand
  const dialog = screen.getByRole('dialog')
  await expect(dialog).toContainText('you keep the upper hand')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(bob).not.toContainText('Admin')

  await bob.getByTestId('role-select').click()
  await screen.getByTestId('role-admin').click()
  await screen.getByTestId('confirm').click()
  await expect(bob).toContainText('Admin', { timeout: 30_000 })
})
