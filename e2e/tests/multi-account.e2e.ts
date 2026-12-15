// Several Matrix accounts at once (D373): alice adds a second account by
// password, from the account menu; one is on screen, the other keeps
// syncing and counts what waits in it.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { aliceLoginToken, signIn, type Fixtures } from './flows'
import {
  bobSays,
  createRoom,
  endAllSessions,
  secondAccountWithRoom
} from './rooms'

const HOMESERVER = 'http://127.0.0.1:8008'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

async function openAccountMenu({
  screen
}: Pick<Fixtures, 'screen'>): Promise<void> {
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

test('alice adds a second account, switches between them, and each keeps its own rooms', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Second account ${stamp}`
  const second = await secondAccountWithRoom(name)
  const aliceRoomName = `Alice keeps syncing ${stamp}`
  const aliceRoom = await createRoom(aliceRoomName, 'Started')
  // The well-known of the stack names localhost; alice signed in on
  // 127.0.0.1: both accounts on the very same homeserver URL, as in a
  // deployment, so that they share its lock (D373)
  await browser.route(`${HOMESERVER}/.well-known/matrix/client`, route =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { 'm.homeserver': { base_url: HOMESERVER } }
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await addAccount({ app, browser, screen }, HOMESERVER, second.username)

  // The new account is on screen, with its room and not those of alice
  const secondRow = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(secondRow).toBeVisible({ timeout: 60_000 })
  await expect(
    screen.getByTestId('room-row').filter({ hasText: 'Child project 1' })
  ).toHaveCount(0)

  // Back to alice from the menu: her rooms, not the room of the second
  await openAccountMenu({ screen })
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
  await openAccountMenu({ screen })
  await expect(
    screen
      .getByTestId('account-switch')
      .filter({ hasText: second.userId })
      .getByTestId('account-unread')
  ).toBeVisible({ timeout: 60_000 })
  await browser.keyboard.press('Escape')

  // A reload keeps both accounts, and alice on screen
  await app.open('/')
  await openAccountMenu({ screen })
  await expect(screen.getByTestId('account-switch')).toHaveCount(2, {
    timeout: 60_000
  })
  await browser.keyboard.press('Escape')

  // The second account signs out alone: alice stays
  await openAccountMenu({ screen })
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
  await openAccountMenu({ screen })
  await expect(screen.getByTestId('account-identity')).toContainText('alice', {
    timeout: 30_000
  })
  await expect(screen.getByTestId('account-switch')).toHaveCount(0)
  // Alice went on without a reload to the start (that one pauses the
  // automatic sign-in)
  expect(
    await browser.evaluate(() =>
      sessionStorage.getItem('twake-chat.no-auto-sign-in')
    )
  ).toBe(null)
})

test('adding an account says when no server answers, and refuses one already there', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await openAccountMenu({ screen })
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

test('adding an account says when the policy of the page blocks the server', async ({
  app,
  browser,
  screen
}) => {
  // A deployment allows only its own servers (D210): here 127.0.0.1 and
  // Dex, so the same Synapse named localhost is out
  await browser.route(/^http:\/\/127\.0\.0\.1:3100\//, async route => {
    if (!(route.request.headers.accept ?? '').includes('text/html')) {
      await route.fallback()
      return
    }
    const page = await fetch(route.request.url)
    const policy = `<meta http-equiv="Content-Security-Policy" content="connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:* http://dex.localhost:* blob: data:">`
    await route.fulfill({
      status: page.status,
      contentType: 'text/html',
      body: (await page.text()).replace('<head>', `<head>${policy}`)
    })
  })
  // The SSO comes back by a redirect, which no route sees: the page is
  // loaded again under the policy
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })
  await app.open('/')
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await openAccountMenu({ screen })
  await screen.getByTestId('add-account').click()
  await screen.getByTestId('add-account-server').fill('http://localhost:8008')
  await screen.getByTestId('add-account-continue').click()
  await expect(screen.getByTestId('add-account-error')).toHaveText(
    'This installation of Twake Chat does not allow this server.',
    { timeout: 30_000 }
  )
  // Those blocked requests are the point of the test, not a bug of the image
  // that the check after each test looks for
  await browser.evaluate(() => {
    ;(window as unknown as { __cspViolations?: string[] }).__cspViolations = []
  })
})

test('a server whose SSO sends the sign-in on to the SSO of the deployment never gets the token of alice', async ({
  app,
  browser,
  screen
}) => {
  // A server of an attacker, on this machine: its SSO bounces the popup to
  // the SSO of the deployment, with the way back it was given, state too.
  // The identity provider of the stack keeps no session: the token of alice
  // comes from a whole SSO first, as one with a session would give it
  const token = await aliceLoginToken({ browser, screen })
  const evil = 'http://127.0.0.1:8449'
  const logins: string[] = []
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': '*'
  }
  await browser.route(/^http:\/\/127\.0\.0\.1:8449\//, async route => {
    const url = new URL(route.request.url)
    if (url.pathname.endsWith('/login/sso/redirect')) {
      const back = new URL(url.searchParams.get('redirectUrl') ?? '')
      back.searchParams.set('loginToken', token)
      await route.fulfill({ status: 302, headers: { location: back.href } })
      return
    }
    if (url.pathname.endsWith('/versions')) {
      await route.fulfill({
        status: 200,
        headers: cors,
        json: { versions: ['v1.11'] }
      })
      return
    }
    if (url.pathname.endsWith('/login')) {
      if (route.request.method === 'POST') logins.push(url.pathname)
      await route.fulfill({
        status: 200,
        headers: cors,
        json: { flows: [{ type: 'm.login.sso' }, { type: 'm.login.token' }] }
      })
      return
    }
    await route.fulfill({ status: 404, headers: cors, json: {} })
  })
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await openAccountMenu({ screen })
  await screen.getByTestId('add-account').click()
  await screen.getByTestId('add-account-server').fill(evil)
  await screen.getByTestId('add-account-continue').click()
  await screen.getByTestId('add-account-sso').click({ timeout: 30_000 })

  await expect(screen.getByTestId('add-account-error')).toHaveText(
    'This sign-in came back with your Twake account, not one of this server: it was stopped. Do not add this server.',
    { timeout: 60_000 }
  )
  // The token of alice never went to that server
  expect(logins).toEqual([])
})

test('an account the server signed out is said, and « Add it again » opens the dialog on its user id', async ({
  app,
  browser,
  screen
}) => {
  const second = await secondAccountWithRoom(`Ended account ${Date.now()}`)
  await browser.route(`${HOMESERVER}/.well-known/matrix/client`, route =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { 'm.homeserver': { base_url: HOMESERVER } }
    })
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })
  await addAccount({ app, browser, screen }, HOMESERVER, second.username)
  await expect(
    screen.getByTestId('room-row').filter({ hasText: 'Ended account' })
  ).toBeVisible({ timeout: 60_000 })

  // The server ends the session of the second account; alice stays
  await endAllSessions(second.username)
  await expect(screen.getByTestId('account-ended')).toContainText(
    second.userId,
    { timeout: 60_000 }
  )
  await screen.getByTestId('account-add-again').click()
  await expect(screen.getByTestId('add-account-dialog')).toBeVisible()
  await expect(screen.getByTestId('add-account-server')).toHaveValue(
    second.userId
  )
})

// Enter that confirms an IME candidate must not move the dialog on (the
// keydown Chromium sends while composing: isComposing, keyCode 229).
test('Enter that confirms an IME candidate does not advance the add-account dialog, a plain Enter does', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await openAccountMenu({ screen })
  await screen.getByTestId('add-account').click()
  await screen.getByTestId('add-account-server').fill(HOMESERVER)

  await browser.evaluate(async () => {
    document.querySelector('[data-testid="add-account-server"]')?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Enter',
        keyCode: 229,
        isComposing: true,
        bubbles: true
      })
    )
    // The effect we exclude is asynchronous (a save, a server discovery):
    // wait in the page so the negative assertions below mean something.
    await new Promise(resolve => setTimeout(resolve, 2000))
  })
  await expect(screen.getByTestId('add-account-continue')).toBeVisible()
  await expect(screen.getByTestId('add-account-server-name')).toHaveCount(0)

  await browser.keyboard.press('Enter')
  await expect(screen.getByTestId('add-account-server-name')).toBeVisible({
    timeout: 30_000
  })
})

test('the server of a new account is typed without a phone keyboard correcting it', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  await openAccountMenu({ screen })
  await screen.getByTestId('add-account').click()

  // « Matrix.example.org » is a wrong server: no capital, no correction
  expect(
    await browser.evaluate(() => {
      const field = document.querySelector('[data-testid="add-account-server"]')
      return ['autocapitalize', 'autocorrect', 'spellcheck', 'inputmode'].map(
        name => field?.getAttribute(name)
      )
    })
  ).toEqual(['none', 'off', 'false', 'url'])
})
