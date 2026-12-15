// Clément, 2026-11-13: with two accounts in one browser, the Chat badge of
// the bottom bar counts the account on screen alone; what waits in another
// account shows as a dot on the avatar button of the app bar (its name says
// so) and as a count in the account menu. Activity and the tab title keep
// adding every account (not tested here).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'
import { secondAccountWithRoom } from './rooms'

const HOMESERVER = 'http://127.0.0.1:8008'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

async function openAccountMenu({
  screen
}: Pick<Fixtures, 'screen'>): Promise<void> {
  await screen.getByTestId('app-bar-account').click({ timeout: 30_000 })
}

test('a message waiting in another account is a dot on the avatar, not on Chat; switching moves the count to Chat', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const second = await secondAccountWithRoom(`Ghost ${stamp}`)
  // Both accounts on the very same homeserver URL, as in a deployment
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
  const chat = screen.getByTestId('nav-chat')
  const avatar = screen.getByTestId('app-bar-account')

  // The second account signs in; alice comes back on screen
  await openAccountMenu({ screen })
  await screen.getByTestId('add-account').click()
  await screen.getByTestId('add-account-server').fill(HOMESERVER)
  await screen.getByTestId('add-account-continue').click()
  await expect(screen.getByTestId('add-account-server-name')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('add-account-user').fill(second.username)
  await screen.getByTestId('add-account-password').fill('password')
  await screen.getByTestId('add-account-sign-in').click()
  await expect(
    screen.getByTestId('room-row').filter({ hasText: `Ghost ${stamp}` })
  ).toBeVisible({ timeout: 60_000 })
  await openAccountMenu({ screen })
  await screen
    .getByTestId('account-switch')
    .filter({ hasText: '@alice:localhost' })
    .click()
  await expect(
    screen.getByTestId('room-row').filter({ hasText: `Ghost ${stamp}` })
  ).toHaveCount(0, { timeout: 30_000 })
  // The only other account is the fresh B, with nothing unread: whatever
  // alice holds unread never shows as a dot on her own button
  await expect(screen.getByTestId('account-unread')).toHaveCount(0)
  const chatBefore = await chat.textContent()

  // Someone writes to the second account: a dot on the avatar button, the
  // Chat badge of alice unchanged
  await second.friendSays(`Anyone there ${stamp}`)
  await expect(screen.getByTestId('account-unread')).toBeVisible({
    timeout: 60_000
  })
  await expect(avatar).toHaveAccessibleName(/another account/i)
  await expect(chat).toHaveText(chatBefore ?? '')

  // The menu lists the unread of the second account
  await openAccountMenu({ screen })
  await expect(
    screen
      .getByTestId('account-switch')
      .filter({ hasText: second.userId })
      .getByTestId('account-unread')
  ).toBeVisible()
  await screen
    .getByTestId('account-switch')
    .filter({ hasText: second.userId })
    .click()

  // The second account on screen: Chat counts its message. Nothing is
  // asserted on the dot here: alice, now the other account, may hold unread
  // rooms of the shared seed.
  await expect(chat).toContainText('1', { timeout: 30_000 })
})
