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
  await expect(screen.getByTestId('account-unread')).toHaveCount(0)
  const chatBefore = await chat.textContent()

  await second.friendSays(`Anyone there ${stamp}`)
  await expect(screen.getByTestId('account-unread')).toBeVisible({
    timeout: 60_000
  })
  await expect(avatar).toHaveAccessibleName(/another account/i)
  await expect(chat).toHaveText(chatBefore ?? '')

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

  await expect(chat).toContainText('1', { timeout: 30_000 })
})
