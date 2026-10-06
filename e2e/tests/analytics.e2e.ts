import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// The analytics endpoint of the server (twake-react-app §12), answered here
const ANALYTICS_URL = 'http://127.0.0.1:9/analytics'
const HOMESERVER = 'http://127.0.0.1:8008'

interface Batch {
  app: string
  version: string
  events: { name: string; properties: object; view?: string; at: string }[]
}

async function aliceAccountData(): Promise<{ token: string; url: string }> {
  const login = (await (
    await fetch(`${HOMESERVER}/_matrix/client/v3/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        type: 'm.login.password',
        identifier: { type: 'm.id.user', user: 'alice' },
        password: 'password'
      })
    })
  ).json()) as { access_token: string; user_id: string }
  return {
    token: login.access_token,
    url: `${HOMESERVER}/_matrix/client/v3/user/${encodeURIComponent(login.user_id)}/account_data/app.twake.chat.analytics_consent`
  }
}

/** Alice's analytics choice, as the server reads it: her account data. */
async function storedConsent(): Promise<unknown> {
  const { token, url } = await aliceAccountData()
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${token}` }
  })
  return response.ok
    ? ((await response.json()) as { granted?: unknown }).granted
    : null
}

test('nothing is sent before the user says yes; then batches of the catalogue only', async fixtures => {
  const { browser, screen } = fixtures
  const batches: Batch[] = []
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        `window.HOMESERVER_URL = '${HOMESERVER}'`,
        `window.ANALYTICS_URL = '${ANALYTICS_URL}'`
      ].join('\n')
    })
  )
  // Another origin, with a bearer: the server answers the CORS preflight
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'authorization, content-type',
    'access-control-allow-methods': 'POST'
  }
  await browser.route(`${ANALYTICS_URL}/**`, async route => {
    if (route.request.method === 'POST' && route.request.postData) {
      batches.push(JSON.parse(route.request.postData) as Batch)
    }
    await route.fulfill({ status: 202, headers: cors, json: {} })
  })

  // Never asked yet (the demo data answered no for the other tests)
  const { token, url } = await aliceAccountData()
  await fetch(url, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}` },
    body: '{}'
  })

  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('consent-bar')).toBeVisible({
    timeout: 30_000
  })
  expect(batches).toEqual([])
  await screen.getByTestId('analytics-accept').click()
  await expect(screen.getByTestId('consent-bar')).toHaveCount(0)
  await screen.getByPlaceholder('Search a conversation').fill('no-such-room')

  // Within the few seconds of a batch
  await expect
    .poll(() => batches.length, { timeout: 15_000 })
    .toBeGreaterThan(0)
  const events = batches.flatMap(batch => batch.events)
  expect(batches[0]?.app).toBe('twake-chat')
  expect(events.map(event => event.name)).toContain('room_list_filtered')
  // A page view carries a route pattern, never an id
  for (const event of events.filter(e => e.name === 'page_viewed')) {
    expect(event.view).toMatch(/^\/(rooms\/:roomId|activity)?$|^\*$/)
  }
  // Never the text typed
  expect(JSON.stringify(batches)).not.toContain('no-such-room')
  // The choice is in the account settings, where the server reads it
  await expect.poll(storedConsent, { timeout: 15_000 }).toBe(true)

  // The settings take the yes back, for the server too
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-analytics').click()
  await expect(screen.getByTestId('toggle-analytics')).toBeChecked()
  await screen.getByTestId('toggle-analytics').click()
  await expect.poll(storedConsent, { timeout: 15_000 }).toBe(false)
})
