import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
const SERVICE = 'https://teams-notifications.twake.test'
const APP_ID = 'com.linagora.twake_teams_connect.activity'
const TEAMS_PAGE = '/teams-e2e'

// TeamsJS takes an answer from its own origin too, so this page can play Teams
const teamsPage = (
  roomId: string
): string => `<!doctype html><html lang="en"><title>Teams</title>
<script>
  const answers = {
    initialize: ['content', 'web', JSON.stringify({ apiVersion: 4, supports: {} }), '2.60.0'],
    getContext: [{ subEntityId: ${JSON.stringify(roomId)} }],
    'authentication.getAuthToken': [true, 'teams-token']
  }
  addEventListener('message', event => {
    const { id, uuidAsString, func } = event.data ?? {}
    if (event.origin !== location.origin || !answers[func]) return
    event.source.postMessage({ id, uuidAsString, args: answers[func] }, event.origin)
  })
</script>
<body style="margin:0"><main><h1>Teams</h1>
<iframe title="Twake Chat" style="border:0;width:100vw;height:90vh" src="/?teams"></iframe></main></body></html>`

interface Pusher {
  app_id: string
  pushkey: string
  data: Record<string, unknown>
}

async function teamsPushers(token: string): Promise<Pusher[]> {
  const response = await fetch(`${HOMESERVER}/_matrix/client/v3/pushers`, {
    headers: { authorization: `Bearer ${token}` }
  })
  const { pushers } = (await response.json()) as { pushers: Pusher[] }
  return pushers.filter(pusher => pusher.app_id === APP_ID)
}

async function removeTeamsPushers(token: string): Promise<void> {
  for (const { app_id, pushkey } of await teamsPushers(token)) {
    await fetch(`${HOMESERVER}/_matrix/client/v3/pushers/set`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ kind: null, app_id, pushkey })
    })
  }
}

test('a tab of Teams shows the whole chat on the room of the link, and pairs its notifications', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Teams ${stamp}`, `from Teams ${stamp}`)
  const token = await login('alice')
  const pairings: unknown[] = []
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        `window.HOMESERVER_URL = '${HOMESERVER}'`,
        `window.TEAMS_TAB_ENABLED = 'true'`,
        `window.TEAMS_NOTIFICATION_SERVICE_URL = '${SERVICE}'`
      ].join('\n')
    })
  )
  await browser.route(`${SERVICE}/pairings`, route => {
    pairings.push(JSON.parse(route.request.postData ?? '{}'))
    return route.fulfill({
      status: 201,
      headers: { 'access-control-allow-origin': '*' },
      json: {
        app_id: APP_ID,
        pushkey: `e2e-${stamp}`,
        data: { url: `${SERVICE}/_matrix/push/v1/notify` }
      }
    })
  })
  await browser.route(`**${TEAMS_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: teamsPage(roomId)
    })
  )
  await browser.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { get: () => 'default' })
  })
  try {
    await signIn({ app, browser, screen }, 'alice', {
      isNotificationPrompt: true
    })
    await expect(screen.getByTestId('notification-prompt')).toBeVisible({
      timeout: 30_000
    })

    await app.open(TEAMS_PAGE)
    const tab = browser.frameLocator('iframe[title="Twake Chat"]')
    await expect(tab.getByTestId('timeline')).toContainText(
      `from Teams ${stamp}`,
      { timeout: 30_000 }
    )
    await expect(tab.getByTestId('room-list')).toBeVisible()
    await expect(tab.getByTestId('notification-prompt')).toHaveCount(0)

    await expect
      .poll(() => teamsPushers(token), { timeout: 30_000 })
      .toMatchObject([
        {
          pushkey: `e2e-${stamp}`,
          data: { url: `${SERVICE}/_matrix/push/v1/notify` }
        }
      ])
    expect(pairings).toMatchObject([
      {
        teams_token: 'teams-token',
        openid_token: expect.stringMatching(/./)
      }
    ])
  } finally {
    await removeTeamsPushers(token)
  }
})
