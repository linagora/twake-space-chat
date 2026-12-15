// A sign-in link is accepted only by the tab that asked for it (D4, login
// CSRF): a loginToken of another account in /callback must not sign in.
import { afterEach, test } from '@e2e-dev/web'
import { credentials, expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const APP = process.env.E2E_APP_URL ?? 'http://127.0.0.1:3100'

/** A login token of alice from the SSO of Synapse, as an attacker holds one. */
async function aliceLoginToken({
  browser,
  screen
}: Pick<Fixtures, 'browser' | 'screen'>): Promise<string> {
  const account = credentials.user('alice')
  const back = `${APP}/embed/callback?state=e2e`
  await browser.goto(
    `http://127.0.0.1:8008/_matrix/client/v3/login/sso/redirect/oidc-twake?redirectUrl=${encodeURIComponent(back)}`
  )
  await screen.getByLabel('Email Address').fill(account.username)
  await screen.getByLabel('Password').fill(account.password)
  await screen.getByRole('button', { name: 'Login' }).click()
  await browser.waitForURL(/loginToken=/, { timeout: 30_000 })
  return new URL(await browser.url()).searchParams.get('loginToken') ?? ''
}

test('a callback this tab did not ask for signs nobody in', async ({
  app,
  browser,
  screen
}) => {
  const token = await aliceLoginToken({ browser, screen })

  // No state, then a state of the attacker: both refused, token unused
  for (const query of [`loginToken=${token}`, `state=x&loginToken=${token}`]) {
    await app.open(`/callback?${query}`)
    await expect(screen.getByRole('alert')).toContainText(
      'This sign-in link was not asked for in this tab',
      { timeout: 30_000 }
    )
    await expect(screen.getByTestId('room-list')).toHaveCount(0)
  }

  // The button still works: its own state comes back
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
})
