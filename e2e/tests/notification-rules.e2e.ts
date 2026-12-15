import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'

async function aliceToken(): Promise<string> {
  const response = await fetch(`${HOMESERVER}/_matrix/client/v3/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'm.login.password',
      identifier: { type: 'm.id.user', user: 'alice' },
      password: 'password'
    })
  })
  return ((await response.json()) as { access_token: string }).access_token
}

async function ruleActions(token: string, rule: string): Promise<unknown[]> {
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/pushrules/global/override/${rule}`,
    { headers: { authorization: `Bearer ${token}` } }
  )
  return ((await response.json()) as { actions: unknown[] }).actions
}

test('the switches of notices and member events write their push rules', async ({
  app,
  browser,
  screen
}) => {
  const token = await aliceToken()
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-notifications').click()

  const notices = screen.getByTestId('rule-notices')
  const invitations = screen.getByTestId('rule-invitations')
  await expect(notices).not.toBeChecked()
  await expect(invitations).toBeChecked()

  try {
    await notices.click()
    await expect
      .poll(() => ruleActions(token, '.m.rule.suppress_notices'), {
        timeout: 15_000
      })
      .toContain('notify')
    await invitations.click()
    await expect
      .poll(() => ruleActions(token, '.m.rule.invite_for_me'), {
        timeout: 15_000
      })
      .toEqual([])
  } finally {
    // Later tests find the defaults of the server
    const put = (rule: string, actions: unknown[]): Promise<Response> =>
      fetch(
        `${HOMESERVER}/_matrix/client/v3/pushrules/global/override/${rule}/actions`,
        {
          method: 'PUT',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${token}`
          },
          body: JSON.stringify({ actions })
        }
      )
    await put('.m.rule.suppress_notices', [])
    await put('.m.rule.invite_for_me', [
      'notify',
      { set_tweak: 'sound', value: 'default' }
    ])
  }
})

test('a request to bring an assistant in has a push rule: its state event matches no default rule', async ({
  app,
  browser,
  screen
}) => {
  const token = await aliceToken()
  await signIn({ app, browser, screen })
  // The app past its loading screen, which the check of every test reads
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })

  await expect
    .poll(
      async () => {
        const response = await fetch(
          `${HOMESERVER}/_matrix/client/v3/pushrules/global/underride/app.twake.chat.assistant_request`,
          { headers: { authorization: `Bearer ${token}` } }
        )
        return response.ok
          ? ((await response.json()) as {
              actions: unknown[]
              conditions: { key: string; pattern?: string; value?: unknown }[]
            })
          : null
      },
      { timeout: 15_000 }
    )
    .toMatchObject({
      actions: ['notify'],
      conditions: [
        { key: 'type', pattern: 'app.twake.chat.assistant_request' },
        { key: 'content.requested', value: true }
      ]
    })
})
