import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, signIn } from './flows'
import {
  aliceMainReceiptEvent,
  bobReads,
  bobSends,
  createDirectRoom,
  createRoom,
  login
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
const SERVICE = 'https://teams-notifications.twake.test'
const SUPPORT = 'https://support.twake.test/chat'
const CALENDAR = 'https://calendar.twake.test'
const APP_ID = 'com.linagora.twake_teams_connect.activity'
const TEAMS_PAGE = '/teams-e2e'
const BUNDLE = '**/static/js/**'
const ANY_ORIGIN = { 'access-control-allow-origin': '*' }

const teamsToken = (claims: { tid: string; oid: string }): string =>
  `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`

interface TeamsPage {
  context?: Record<string, string>
  token?: string
  frame?: 'content' | 'authentication'
  src?: string
}

// TeamsJS takes an answer from its own origin too, so this page can play Teams.
// TeamsJS opens a sign-in window on https only: the page shows it in its frame
const teamsPage = ({
  context = {},
  token = 'teams-token',
  frame = 'content',
  src = '/?teams'
}: TeamsPage): string => `<!doctype html><html lang="en"><title>Teams</title>
<script>
  const answers = {
    initialize: ['${frame}', 'web', JSON.stringify({ apiVersion: 4, supports: {} }), '2.60.0'],
    getContext: [${JSON.stringify(context)}],
    'authentication.getAuthToken': [true, ${JSON.stringify(token)}]
  }
  addEventListener('message', event => {
    const { id, uuidAsString, func, args } = event.data ?? {}
    if (event.origin !== location.origin) return
    if (func?.startsWith('authentication.authenticate.')) {
      document.querySelector('output').textContent = args[0]
    }
    if (!answers[func]) return
    event.source.postMessage({ id, uuidAsString, args: answers[func] }, event.origin)
  })
</script>
<body style="margin:0"><main aria-label="Teams"><h1>Teams</h1><output></output>
<iframe title="Twake Chat" style="border:0;width:100vw;height:90vh" src="${src}"></iframe></main></body></html>`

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

async function deployInTeams(
  { browser }: Pick<Fixtures, 'browser'>,
  { settings = {}, page }: { settings?: Record<string, string>; page: string }
): Promise<void> {
  const values = {
    ...settings,
    TEAMS_TAB_ENABLED: 'true',
    TEAMS_NOTIFICATION_SERVICE_URL: SERVICE
  }
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: Object.entries(values)
        .map(([name, value]) => `window.${name} = '${value}'`)
        .join('\n')
    })
  )
  await browser.route(`**${TEAMS_PAGE}`, route =>
    route.fulfill({ status: 200, contentType: 'text/html', body: page })
  )
}

const composerBottom = (browser: Fixtures['browser']): Promise<number> =>
  browser.evaluate(() => {
    const tab = document.querySelector('iframe')?.contentDocument
    const composer = tab?.querySelector('[data-testid="composer-attach"]')
    return composer?.getBoundingClientRect().bottom ?? 0
  })

const leaveVisible = (
  browser: Fixtures['browser'],
  height: number | null
): Promise<null> =>
  browser.evaluate((visible: number | null) => {
    const viewport =
      document.querySelector('iframe')?.contentWindow?.visualViewport
    if (!viewport) return null
    if (visible === null) Reflect.deleteProperty(viewport, 'height')
    else {
      Object.defineProperty(viewport, 'height', {
        value: visible,
        configurable: true
      })
    }
    viewport.dispatchEvent(new Event('resize'))
    return null
  }, height)

const deleteMessage = async (
  tab: ReturnType<Fixtures['browser']['frameLocator']>
): Promise<void> => {
  await tab.getByTestId('message-hover').last().hover()
  await tab.getByTestId('message-more').last().click()
  await tab.getByTestId('message-delete').click()
  await tab.getByTestId('confirm').click()
  await expect(tab.getByTestId('undo-notice')).toContainText(
    '1 message will be deleted.'
  )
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
  await deployInTeams(
    { browser },
    {
      settings: { HOMESERVER_URL: HOMESERVER, TWAKE_CALENDAR_URL: CALENDAR },
      page: teamsPage({ context: { subEntityId: roomId } })
    }
  )
  await browser.route(`${SERVICE}/pairings`, route => {
    pairings.push(JSON.parse(route.request.postData ?? '{}'))
    return route.fulfill({
      status: 201,
      headers: ANY_ORIGIN,
      json: {
        app_id: APP_ID,
        pushkey: `e2e-${stamp}`,
        data: { url: `${SERVICE}/_matrix/push/v1/notify` }
      }
    })
  })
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

    // The keyboard of iOS tells nobody but the visual viewport
    const atRest = await composerBottom(browser)
    expect(atRest).toBeGreaterThan(300)
    await leaveVisible(browser, 300)
    await expect.poll(() => composerBottom(browser)).toBeLessThanOrEqual(300)
    await leaveVisible(browser, null)
    await expect.poll(() => composerBottom(browser)).toBe(atRest)

    await tab.getByTestId('composer-attach').click()
    await tab.getByTestId('composer-meeting').click()
    await expect(tab.getByTestId('meeting-tab-refused')).toContainText(
      'Twake Calendar opens outside Teams.',
      { timeout: 30_000 }
    )
    await expect(tab.getByTestId('meeting-open-calendar')).toHaveAttribute(
      'href',
      new RegExp(`^${CALENDAR}/`)
    )

    await expect(tab.getByTestId('app-bar-region')).toHaveCount(0)
    await expect(tab.getByTestId('nav-chat')).toHaveCount(0)
    await tab.getByTestId('sections-menu').click()
    await expect(tab.getByTestId('nav-chat')).toHaveAttribute(
      'aria-current',
      'page'
    )
    await tab.getByTestId('nav-contacts').click()
    await expect(tab.getByTestId('contacts-search')).toBeVisible()
    await expect(
      tab.getByRole('button', { name: 'Start a Twake Chat call' })
    ).toBeVisible()
    await tab.getByTestId('sections-menu').click()
    await tab.getByTestId('open-settings').click()
    await expect(tab.getByTestId('settings-profile')).toBeVisible()

    await tab.getByTestId('open-folders').click()
    const folders = tab.getByTestId('folder-row')
    await expect(folders.first()).toBeVisible()
    const count = await folders.count()
    await tab.getByTestId('folder-row-menu').first().click()
    await tab.getByTestId('folder-delete').click()
    await tab.getByTestId('confirm').click()
    await expect(folders).toHaveCount(count - 1)
    await tab.getByTestId('undo').click()
    await expect(folders).toHaveCount(count)

    await tab.getByTestId('sections-menu').click()
    await tab.getByTestId('nav-chat').click()
    await expect(tab.getByTestId('room-list')).toBeVisible()

    await tab.getByTestId('room-row').first().click()
    await deleteMessage(tab)
    await tab.getByTestId('undo').click()
    await expect(tab.getByTestId('undo-notice')).toHaveCount(0)
    await expect(tab.getByTestId('notice-deleted')).toHaveCount(0)
    await deleteMessage(tab)
    await expect(tab.getByTestId('notice-deleted')).toBeVisible({
      timeout: 30_000
    })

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

test('a deletion that can still be undone is done when the person signs out from the accounts', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Teams ${stamp}`, `from Teams ${stamp}`)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await deployInTeams(
    { browser },
    {
      settings: { HOMESERVER_URL: HOMESERVER },
      page: teamsPage({ context: { subEntityId: roomId } })
    }
  )

  await app.open(TEAMS_PAGE)
  const tab = browser.frameLocator('iframe[title="Twake Chat"]')
  await expect(tab.getByTestId('timeline')).toContainText(
    `from Teams ${stamp}`,
    { timeout: 30_000 }
  )
  await deleteMessage(tab)
  await tab.getByTestId('sections-menu').click()
  await tab.getByTestId('open-settings').click()
  await tab.getByTestId('open-accounts').click()
  await tab.getByTestId('accounts-sign-out').click()

  await expect(tab.getByTestId('login')).toBeVisible({ timeout: 30_000 })
  expect(await bobReads(roomId)).not.toContain(`from Teams ${stamp}`)
})

test('a deletion that can still be undone is done when Teams takes the tab away', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Teams ${stamp}`, `from Teams ${stamp}`)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await deployInTeams(
    { browser },
    {
      settings: { HOMESERVER_URL: HOMESERVER },
      page: teamsPage({ context: { subEntityId: roomId } })
    }
  )

  await app.open(TEAMS_PAGE)
  const tab = browser.frameLocator('iframe[title="Twake Chat"]')
  await expect(tab.getByTestId('timeline')).toContainText(
    `from Teams ${stamp}`,
    { timeout: 30_000 }
  )
  await deleteMessage(tab)
  // Teams on the web removes the frame of an app that is left
  await browser.evaluate(() => {
    document.querySelector('iframe')?.remove()
  })

  await expect
    .poll(() => bobReads(roomId), { timeout: 5_000 })
    .not.toContain(`from Teams ${stamp}`)
})

test('a tab that a notification opens reads its chat, under its name and never its id', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  // The tab has not synced the chat of the notification yet
  await app.open('/config.json')
  const roomId = await createDirectRoom(`first ${stamp}`)
  const eventId = await bobSends(roomId, 'm.room.message', {
    msgtype: 'm.text',
    body: `from Teams ${stamp}`
  })
  const sync = Promise.withResolvers<undefined>()
  await browser.route('**/org.matrix.simplified_msc3575/sync*', async route => {
    await sync.promise
    await route.continue()
  })
  await deployInTeams(
    { browser },
    {
      settings: { HOMESERVER_URL: HOMESERVER },
      page: teamsPage({ context: { subEntityId: roomId } })
    }
  )
  // The click was on the notification: the focus stays in Teams
  await browser.addInitScript(() => {
    if (window === window.top) return
    HTMLElement.prototype.focus = () => undefined
    new MutationObserver(() => {
      const title = document.querySelector('[data-testid="pane-header"] h1')
      if (title?.textContent.startsWith('!')) window.name = title.textContent
    }).observe(document, {
      subtree: true,
      childList: true,
      characterData: true
    })
  })

  await app.open(TEAMS_PAGE)
  const tab = browser.frameLocator('iframe[title="Twake Chat"]')
  await expect(tab.getByTestId('pane-header')).toContainText('bob', {
    timeout: 30_000
  })
  const idShown = await browser.evaluate(
    () => document.querySelector('iframe')?.contentWindow?.name ?? null
  )
  expect(idShown).toBe('')
  sync.resolve(undefined)
  await expect(tab.getByTestId('timeline')).toContainText(
    `from Teams ${stamp}`,
    { timeout: 30_000 }
  )
  await expect
    .poll(() => aliceMainReceiptEvent(roomId), { timeout: 30_000 })
    .toBe(eventId)
})

test('a tab whose chat did not start reloads it, without the browser and its button', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await deployInTeams(
    { browser },
    { settings: { HOMESERVER_URL: HOMESERVER }, page: teamsPage({}) }
  )
  // The first start alone finds no worker
  await browser.addInitScript(() => {
    if (window === window.top || window.name === 'failed once') return
    window.name = 'failed once'
    Object.assign(window, {
      SharedWorker: class {
        constructor() {
          throw new Error('no worker')
        }
      }
    })
  })

  await app.open(TEAMS_PAGE)
  const tab = browser.frameLocator('iframe[title="Twake Chat"]')
  await expect(tab.getByRole('alert')).toContainText(
    'The chat could not start',
    { timeout: 30_000 }
  )
  await tab.getByRole('button', { name: 'Reload' }).click()

  await expect(tab.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
})

test('the tab speaks the language of Teams before the sign-in', async ({
  app,
  browser
}) => {
  await deployInTeams(
    { browser },
    {
      settings: { HOMESERVER_URL: HOMESERVER },
      page: teamsPage({ context: { locale: 'fr-fr' } })
    }
  )

  await app.open(TEAMS_PAGE)
  const tab = browser.frameLocator('iframe[title="Twake Chat"]')
  await expect(tab.getByTestId('sign-in')).toHaveText(
    'Se connecter avec Twake',
    { timeout: 30_000 }
  )
})

test('the tab says that it loads until the bundle draws it', async ({
  app,
  browser
}) => {
  await deployInTeams(
    { browser },
    { settings: { HOMESERVER_URL: HOMESERVER }, page: teamsPage({}) }
  )
  await app.open(TEAMS_PAGE)
  const bundle = Promise.withResolvers<undefined>()
  await browser.route(BUNDLE, async route => {
    await bundle.promise
    await route.continue()
  })
  const tab = browser.frameLocator('iframe[title="Twake Chat"]')
  const page = tab.getByTestId('starting-page')

  const opened = app.open(TEAMS_PAGE)
  await expect(page.getByText('Loading Twake Chat…')).toBeVisible()
  bundle.resolve(undefined)

  await opened
  await expect(tab.getByTestId('login')).toBeVisible({ timeout: 30_000 })
  await expect(page).toBeHidden()
})

test('the tab says what to do when the browser cannot read the bundle', async ({
  app,
  browser
}) => {
  await deployInTeams(
    { browser },
    { settings: { HOMESERVER_URL: HOMESERVER }, page: teamsPage({}) }
  )
  await browser.route(BUNDLE, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: 'a syntax that this browser does not know'
    })
  )

  await app.open(TEAMS_PAGE)
  const tab = browser.frameLocator('iframe[title="Twake Chat"]')
  await expect(tab.getByTestId('starting-page')).toHaveText(
    'Twake Chat could not start. Reload the page. If this message comes back, update your browser.'
  )
})

for (const [which, context, answer] of [
  [
    'outside the list of the deployment nothing but the id of this app',
    { appId: 'e2e-another-app' },
    'teams-app-refused:e2e-another-app'
  ],
  ['that Teams does not name nothing at all', {}, 'teams-app-unnamed']
] as const) {
  test(`the sign-in window gives an app ${which}`, async ({
    app,
    browser,
    screen
  }) => {
    const signInPage = new URLSearchParams({
      state: 'teams-e2e',
      to: `${HOMESERVER}/_matrix/client/v3/login/sso/redirect`
    })
    await deployInTeams(
      { browser },
      {
        settings: { HOMESERVER_URL: HOMESERVER, TEAMS_APP_IDS: 'e2e-our-app' },
        page: teamsPage({
          context,
          frame: 'authentication',
          src: `/embed/teams-start?${String(signInPage)}`
        })
      }
    )

    await app.open(TEAMS_PAGE)

    await expect(screen.getByRole('status')).toHaveText(answer, {
      timeout: 30_000
    })
  })
}

test('one address for every tenant: outside Teams, it says where Chat opens and offers no sign-in', async ({
  app,
  browser,
  screen
}) => {
  await deployInTeams({ browser }, { page: teamsPage({}) })
  await browser.route('**/config.json', route =>
    route.fulfill({ status: 200, json: { support_url: SUPPORT } })
  )

  await app.open('/')

  await expect(screen.getByTestId('teams-tenant')).toContainText(
    'only works in Microsoft Teams',
    { timeout: 30_000 }
  )
  await expect(screen.getByTestId('login')).toHaveCount(0)
  await expectNoAxeViolations(browser)
})

test('one address for every tenant: the tab says that the organization is not connected, then signs in at its homeserver', async ({
  app,
  browser
}) => {
  const token = teamsToken({ tid: 'e2e-tenant', oid: 'e2e-person' })
  const asked: unknown[] = []
  let isConnected = false
  await deployInTeams({ browser }, { page: teamsPage({ token }) })
  await browser.route('**/config.json', route =>
    route.fulfill({ status: 200, json: { support_url: SUPPORT } })
  )
  await browser.route(`${SERVICE}/homeserver`, route => {
    asked.push(JSON.parse(route.request.postData ?? '{}'))
    return isConnected
      ? route.fulfill({
          status: 200,
          headers: ANY_ORIGIN,
          json: {
            base_url: HOMESERVER,
            server_name: 'localhost',
            sign_in_code: 'e2e-code'
          }
        })
      : route.fulfill({
          status: 404,
          headers: ANY_ORIGIN,
          json: { error: 'tenant_not_served' }
        })
  })

  await app.open(TEAMS_PAGE)
  const tab = browser.frameLocator('iframe[title="Twake Chat"]')
  await expect(tab.getByTestId('teams-tenant')).toContainText(
    'not connected to Twake Chat yet',
    { timeout: 30_000 }
  )
  await expect(tab.getByTestId('contact-link')).toHaveAttribute('href', SUPPORT)
  const sign = await browser.evaluate(() => {
    const link = document
      .querySelector('iframe')
      ?.contentDocument?.querySelector('[data-testid="contact-link"]')
    return link ? getComputedStyle(link, '::after').maskImage : 'none'
  })
  expect(sign).toContain('data:image/svg+xml')
  await expectNoAxeViolations(browser)

  isConnected = true
  await tab.getByTestId('teams-tenant-check').click()
  await expect(tab.getByTestId('login')).toBeVisible({ timeout: 30_000 })
  await expect(tab.getByTestId('login')).not.toContainText('127.0.0.1')
  await expect(tab.getByTestId('contact-link')).toHaveAttribute('href', SUPPORT)

  const signInWindow = teamsPage({
    frame: 'authentication',
    src: '/embed/teams-start?state=teams-e2e&code=e2e-code'
  })
  await deployInTeams({ browser }, { page: signInWindow })
  await browser.route(
    `${HOMESERVER}/_matrix/client/**/sso/redirect?**`,
    route =>
      route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<html lang="en"><title>Sign-in</title><main><h1>Its homeserver</h1>'
      })
  )
  await app.open(TEAMS_PAGE)
  await expect(tab.getByRole('heading')).toHaveText('Its homeserver', {
    timeout: 30_000
  })
  expect(asked).toEqual([
    { teams_token: token },
    { teams_token: token },
    { sign_in_code: 'e2e-code' }
  ])
})
