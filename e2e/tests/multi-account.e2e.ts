// Several Matrix accounts at once (D368): alice adds a second account by
// password, from the account menu; one is on screen, the other keeps
// syncing and counts what waits in it.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'
import { bobSays, createRoom, secondAccountWithRoom } from './rooms'

const HOMESERVER = 'http://127.0.0.1:8008'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

async function openAccountMenu({ screen }: Fixtures): Promise<void> {
  await screen.getByTestId('app-bar-account').click({ timeout: 30_000 })
}

/** Adds an account through the menu, by the password form of its homeserver. */
async function addAccount(
  fixtures: Fixtures,
  server: string,
  username: string
): Promise<void> {
  const { screen } = fixtures
  await openAccountMenu(fixtures)
  await screen.getByTestId('add-account').click()
  await screen.getByTestId('add-account-server').fill(server)
  await screen.getByTestId('add-account-continue').click()
  await expect(screen.getByTestId('add-account-server-name')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('add-account-user').fill(username)
  await screen.getByTestId('add-account-password').fill('password')
  await screen.getByTestId('add-account-sign-in').click()
}

test('alice adds a second account, switches between them, and each keeps its own rooms', async fixtures => {
  const { screen, app } = fixtures
  const stamp = String(Date.now())
  const name = `Second account ${stamp}`
  const second = await secondAccountWithRoom(name)
  const aliceRoomName = `Alice keeps syncing ${stamp}`
  const aliceRoom = await createRoom(aliceRoomName, 'Started')
  // The well-known of the stack names localhost; alice signed in on
  // 127.0.0.1: both accounts on the very same homeserver URL, as in a
  // deployment, so that they share its lock (D368)
  await fixtures.browser.route(
    `${HOMESERVER}/.well-known/matrix/client`,
    route =>
      route.fulfill({
        status: 200,
        headers: { 'access-control-allow-origin': '*' },
        json: { 'm.homeserver': { base_url: HOMESERVER } }
      })
  )
  await signIn(fixtures)
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await addAccount(fixtures, HOMESERVER, second.username)

  // The new account is on screen, with its room and not those of alice
  const secondRow = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(secondRow).toBeVisible({ timeout: 60_000 })
  await expect(
    screen.getByTestId('room-row').filter({ hasText: 'Child project 1' })
  ).toHaveCount(0)

  // Back to alice from the menu: her rooms, not the room of the second
  await openAccountMenu(fixtures)
  await expect(screen.getByTestId('account-switch')).toHaveCount(2)
  await screen
    .getByTestId('account-switch')
    .filter({ hasText: '@alice:localhost' })
    .click()
  await expect(secondRow).toHaveCount(0, { timeout: 30_000 })

  // Alice still syncs once the second account runs beside her (both on the
  // same homeserver share its lock): a new message of bob reaches her
  const late = `Still in sync ${stamp}`
  await bobSays(aliceRoom, late)
  await expect(
    screen.getByTestId('room-row').filter({ hasText: aliceRoomName })
  ).toContainText(late, { timeout: 60_000 })

  // The second account keeps syncing: a message there counts in the menu
  await second.friendSays(`While away ${stamp}`)
  await openAccountMenu(fixtures)
  await expect(
    screen
      .getByTestId('account-switch')
      .filter({ hasText: second.userId })
      .getByTestId('account-unread')
  ).toBeVisible({ timeout: 60_000 })
  await fixtures.browser.keyboard.press('Escape')

  // A reload keeps both accounts, and alice on screen
  await app.open('/')
  await openAccountMenu(fixtures)
  await expect(screen.getByTestId('account-switch')).toHaveCount(2, {
    timeout: 60_000
  })
  await fixtures.browser.keyboard.press('Escape')

  // The second account signs out alone: alice stays
  await openAccountMenu(fixtures)
  await screen
    .getByTestId('account-switch')
    .filter({ hasText: second.userId })
    .click()
  await expect(secondRow).toBeVisible({ timeout: 30_000 })
  await app.open('/settings/accounts')
  await screen.getByTestId('accounts-sign-out').click({ timeout: 30_000 })
  // Alice comes on screen, at her room list
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await expect(secondRow).toHaveCount(0, { timeout: 30_000 })
  await openAccountMenu(fixtures)
  await expect(screen.getByTestId('account-identity')).toContainText('alice', {
    timeout: 30_000
  })
  await expect(screen.getByTestId('account-switch')).toHaveCount(0)
  // Alice went on without a reload to the start (that one pauses the
  // automatic sign-in)
  expect(
    await fixtures.browser.evaluate(() =>
      sessionStorage.getItem('twake-chat.no-auto-sign-in')
    )
  ).toBe(null)
})

test('adding an account says when no server answers, and refuses one already there', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await openAccountMenu(fixtures)
  await screen.getByTestId('add-account').click()
  await screen.getByTestId('add-account-server').fill('http://127.0.0.1:9')
  await screen.getByTestId('add-account-continue').click()
  await expect(screen.getByTestId('add-account-error')).toHaveText(
    'No Matrix server answers at this address.',
    { timeout: 30_000 }
  )

  // alice herself, by password: refused, and the device just made goes
  await screen.getByTestId('add-account-server').fill(HOMESERVER)
  await screen.getByTestId('add-account-continue').click()
  await screen.getByTestId('add-account-user').fill('alice')
  await screen.getByTestId('add-account-password').fill('password')
  await screen.getByTestId('add-account-sign-in').click()
  await expect(screen.getByTestId('add-account-error')).toHaveText(
    'This account is already added.',
    { timeout: 30_000 }
  )
})
