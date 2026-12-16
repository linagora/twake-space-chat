import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, bobIsTheAssistant, openRoom, signIn } from './flows'
import {
  aliceMarksDirectWithBob,
  bobAsks,
  bobRoomAliceJoined,
  createRoom
} from './rooms'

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

/** Alice is never asked yet (the demo data answered no for the other tests). */
async function forgetConsent(): Promise<void> {
  const { token, url } = await aliceAccountData()
  await fetch(url, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}` },
    body: '{}'
  })
}

test('with a Sentry DSN and no analytics endpoint, the bar asks about error reports', async ({
  app,
  browser,
  screen
}) => {
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        `window.HOMESERVER_URL = '${HOMESERVER}'`,
        // Nothing listens on port 9: no event leaves the test
        `window.SENTRY_DSN = 'http://key@127.0.0.1:9/1'`
      ].join('\n')
    })
  )
  // No side service either: it would carry the analytics (D404)
  const wellKnown = (await (
    await fetch(`${HOMESERVER}/.well-known/matrix/client`)
  ).json()) as Record<string, Record<string, unknown>>
  await browser.route(`${HOMESERVER}/.well-known/matrix/client`, route =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: {
        ...wellKnown,
        'app.twake.chat': {
          ...wellKnown['app.twake.chat'],
          side_service: null,
          assistants: null
        }
      }
    })
  )
  await forgetConsent()

  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('consent-bar')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('consent-bar')).toContainText('error')
  await screen.getByTestId('analytics-accept').click()
  await expect(screen.getByTestId('consent-bar')).toHaveCount(0)
  // The same account data as the analytics choice, where the server reads it
  await expect.poll(storedConsent, { timeout: 15_000 }).toBe(true)

  // The settings take it back, under the name of what is configured
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-analytics').click()
  await expect(screen.getByTestId('toggle-analytics')).toBeChecked()
  // The switch says what it sends, as the bar did
  await expect(screen.getByTestId('analytics-help')).toContainText(
    'anonymous report'
  )
  await screen.getByTestId('toggle-analytics').click()
  await expect.poll(storedConsent, { timeout: 15_000 }).toBe(false)
})

test('nothing is sent before the user says yes; then batches of the catalogue only', async ({
  app,
  browser,
  screen
}) => {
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

  await forgetConsent()

  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('consent-bar')).toBeVisible({
    timeout: 30_000
  })
  expect(batches).toEqual([])
  await screen.getByTestId('analytics-accept').click()
  await expect(screen.getByTestId('consent-bar')).toHaveCount(0)
  await screen.getByTestId('room-list-search').fill('no-such-room')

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

test('the consent bar is a strip along the bottom and hides neither the composer nor its send button, on a desktop and a phone', async ({
  app,
  browser,
  screen
}) => {
  const name = `Consent ${String(Date.now())}`
  await bobRoomAliceJoined(name)
  await forgetConsent()
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('consent-bar')).toBeVisible({
    timeout: 30_000
  })
  await openRoom({ screen }, name)

  for (const viewport of [
    { width: 1280, height: 720 },
    { width: 390, height: 844 }
  ]) {
    await browser.setViewport(viewport)
    await expect(screen.getByTestId('consent-bar')).toBeVisible()
    const composer = screen.getByTestId('composer-input')
    await expect(composer).toBeVisible()
    // The bar lies under the composer, never over it
    const measure = (): Promise<
      [
        {
          top: number
          bottom: number
          left: number
          right: number
          height: number
          width: number
          viewportHeight: number
          reserve: number
        } | null,
        { bottom: number } | null
      ]
    > =>
      browser.evaluate(() => {
        const rect = (id: string): DOMRect | undefined =>
          document
            .querySelector(`[data-testid="${id}"]`)
            ?.getBoundingClientRect()
        const bar = rect('consent-bar')
        const field = rect('composer-input')
        return [
          bar
            ? {
                top: bar.top,
                bottom: bar.bottom,
                left: bar.left,
                right: bar.right,
                height: bar.height,
                width: document.documentElement.clientWidth,
                viewportHeight: window.innerHeight,
                reserve: parseFloat(
                  document.documentElement.style.getPropertyValue(
                    '--consent-bar-space'
                  )
                )
              }
            : null,
          field ? { bottom: field.bottom } : null
        ]
      })
    // The bar slides in for 300 ms: wait until it rests on the bottom edge
    await expect
      .poll(async () => {
        const [rest] = await measure()
        return rest ? rest.bottom === rest.viewportHeight : false
      })
      .toBe(true)
    const [bar, field] = await measure()
    // The bar is a strip across the viewport, flush with its bottom edge
    expect(bar?.left).toBe(0)
    expect(bar?.right).toBe(bar?.width)
    // The screen reserves exactly the height of the bar
    expect(Math.round(bar?.reserve ?? -1)).toBe(Math.round(bar?.height ?? -2))
    expect(field?.bottom ?? Infinity).toBeLessThanOrEqual(bar?.top ?? 0)
    await composer.click()
    await expect(composer).toBeFocused()
  }
})

test('after consent, a click and a route change are captured with a test id and a visible time', async ({
  app,
  browser,
  screen
}) => {
  const batches: Batch[] = []
  const name = `Capture ${String(Date.now())}`
  await bobRoomAliceJoined(name)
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
  await forgetConsent()

  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('consent-bar')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('analytics-accept').click()
  await expect(screen.getByTestId('consent-bar')).toHaveCount(0)
  // A button of the sidebar: the route changes, the view of the list is left
  await screen.getByTestId('nav-activity').click()

  await expect
    .poll(
      () =>
        batches
          .flatMap(batch => batch.events)
          .some(event => event.name === 'page_left'),
      { timeout: 15_000 }
    )
    .toBe(true)
  const events = batches.flatMap(batch => batch.events)
  const click = events.find(
    event =>
      event.name === 'ui_clicked' &&
      (event.properties as { target?: string }).target === 'nav-activity'
  )
  expect(click).toBeTruthy()
  expect(Object.keys(click?.properties ?? {}).sort()).toEqual([
    'input',
    'role',
    'target',
    'view'
  ])
  const left = events.find(event => event.name === 'page_left')
  expect(
    (left?.properties as { durationMs: number }).durationMs
  ).toBeGreaterThan(0)
  expect(events.map(event => event.name)).toContain('session_started')
  // Never the name of a room of the list
  expect(JSON.stringify(batches)).not.toContain(name)
})

// Need of 2026-11-09 (Clément): « every choice of personalisation and every
// page viewed is tracked »: a switch says the state chosen (`checked`), a
// dialog closed says how long it was seen (`dialog_left`)
test('with consent, a switch reports the state chosen and a dialog closed reports its time', async ({
  app,
  browser,
  screen
}) => {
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
  await forgetConsent()

  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('consent-bar')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('analytics-accept').click()
  await expect(screen.getByTestId('consent-bar')).toHaveCount(0)

  // A switch of the Settings: the state it is turned to
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-appearance').click()
  await expect(screen.getByTestId('toggle-grayscale')).toBeVisible()
  const wasOn = await browser.evaluate(
    () =>
      (
        document.querySelector(
          '[data-testid="toggle-grayscale"]'
        ) as HTMLInputElement | null
      )?.checked ?? false
  )
  await screen.getByTestId('toggle-grayscale').click()

  // A dialog opened then closed
  await screen.getByTestId('open-accounts').click()
  await screen.getByTestId('accounts-add').click()
  await expect(screen.getByTestId('add-account-dialog')).toBeVisible()
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('add-account-dialog')).toHaveCount(0)

  const sent = (): Batch['events'] => batches.flatMap(batch => batch.events)
  await expect
    .poll(() => sent().some(event => event.name === 'dialog_left'), {
      timeout: 15_000
    })
    .toBe(true)
  // Plain reads: the runner of the e2e has no asymmetric matchers
  const events = sent()
  const toggle = events.find(
    event =>
      event.name === 'ui_clicked' &&
      (event.properties as { target?: string }).target === 'toggle-grayscale'
  )?.properties as { checked?: boolean } | undefined
  expect(toggle?.checked).toBe(!wasOn)
  const dialog = events.find(event => event.name === 'dialog_left')
    ?.properties as
    { dialog?: string; view?: string; durationMs?: number } | undefined
  expect(dialog?.dialog).toBe('add-account-dialog')
  expect(dialog?.view).toBe('/settings/:section')
  expect(typeof dialog?.durationMs).toBe('number')

  // Back as it was, for the other tests
  await screen.getByTestId('open-appearance').click()
  await screen.getByTestId('toggle-grayscale').click()
})

/**
 * Alice signed in with the analytics endpoint answered here, and her yes
 * given: the events it receives, read as they come.
 */
async function signInConsenting(
  fixtures: Fixtures
): Promise<() => Batch['events']> {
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
  await forgetConsent()

  await signIn(fixtures)
  await expect(screen.getByTestId('consent-bar')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('analytics-accept').click()
  await expect(screen.getByTestId('consent-bar')).toHaveCount(0)
  return () => batches.flatMap(batch => batch.events)
}

// Need of 2026-11-25 (analytics plan, « The weekly snapshot »): once per ISO
// week, each browser that consented tells the options of Personalization,
// the browser and the system coarse, never the user agent
test('after consent, one settings snapshot tells the options of Personalization, and a reload in the same week tells none again', async ({
  app,
  browser,
  screen
}) => {
  const sent = await signInConsenting({ app, browser, screen })
  const snapshots = (): Batch['events'] =>
    sent().filter(event => event.name === 'settings_snapshot')

  await expect
    .poll(() => snapshots().length, { timeout: 15_000 })
    .toBeGreaterThan(0)
  const snapshot = snapshots()[0]?.properties as Record<string, unknown>
  for (const key of ['themeMode', 'language', 'textSize', 'browser', 'os']) {
    expect(Object.keys(snapshot)).toContain(key)
  }
  expect(['light', 'dark', 'system']).toContain(snapshot.themeMode)
  expect(['small', 'normal', 'large']).toContain(snapshot.textSize)
  expect(['chrome', 'edge', 'firefox', 'safari', 'other']).toContain(
    snapshot.browser
  )
  expect(['mac', 'windows', 'linux', 'ios', 'android', 'other']).toContain(
    snapshot.os
  )
  // The window and the screen as coarse buckets, never pixels
  const widths = ['under-769', '769-1279', '1280-1679', '1680-up']
  expect(Object.keys(snapshot)).toContain('viewport')
  expect(Object.keys(snapshot)).toContain('screen')
  expect(widths).toContain(snapshot.viewport)
  expect(widths).toContain(snapshot.screen)
  // The browser named coarsely, never its user agent
  expect(Object.keys(snapshot)).not.toContain('userAgent')
  const userAgent = await browser.evaluate(() => navigator.userAgent)
  expect(JSON.stringify(sent())).not.toContain(userAgent)

  // The same browser, the same week: the page loads again, no second one
  await browser.reload()
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('room-list-search').fill('after-reload')
  await expect
    .poll(
      () => sent().filter(event => event.name === 'room_list_filtered').length,
      { timeout: 15_000 }
    )
    .toBeGreaterThan(0)
  // The choices of the account data answered long before: the time of a
  // batch more for a late snapshot to show
  await new Promise(resolve => setTimeout(resolve, 5_000))
  expect(snapshots().length).toBe(1)
})

// Need of 2026-11-25 (analytics plan, « Rage click »): three clicks or more on
// one control within one second are told once, with the control and the count
test('three quick clicks on one control are told as one rage click with its target and count', async ({
  app,
  browser,
  screen
}) => {
  const sent = await signInConsenting({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })

  // A button of the sidebar: clicked again, it stays on the same view
  const target = screen.getByTestId('nav-activity')
  await target.click()
  await target.click()
  await target.click()

  const rages = (): Batch['events'] =>
    sent().filter(
      event =>
        event.name === 'ui_rage_clicked' &&
        (event.properties as { target?: string }).target === 'nav-activity'
    )
  await expect
    .poll(() => rages().length, { timeout: 15_000 })
    .toBeGreaterThan(0)
  expect(rages().length).toBe(1)
  expect(
    (rages()[0]?.properties as { count: number }).count
  ).toBeGreaterThanOrEqual(3)
})

// Need of 2026-11-25 (analytics plan: « How many DMs, rooms, threads does a
// visit open? »): an opening says the kind of the conversation. D805,
// 2026-12-03: and no event leaves with a room id, so the opening is found by
// what follows the click, never by the id of the room
test('opening a direct conversation is told as a room opened of kind direct, and no event carries a room id', async ({
  app,
  browser,
  screen
}) => {
  const name = `Direct analytics ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello Alice')
  await aliceMarksDirectWithBob(roomId)
  const sent = await signInConsenting({ app, browser, screen })
  const before = sent().length

  await openRoom({ screen }, name)

  const opened = (): Batch['events'] =>
    sent()
      .slice(before)
      .filter(event => event.name === 'room_opened')
  await expect
    .poll(() => opened().length, { timeout: 15_000 })
    .toBeGreaterThan(0)
  expect((opened()[0]?.properties as { kind?: string }).kind).toBe('direct')
  for (const event of sent()) {
    expect(Object.keys(event.properties)).not.toContain('roomId')
    expect(Object.keys(event.properties)).not.toContain('toRoomId')
  }
  expect(JSON.stringify(sent())).not.toContain(roomId)
})

// Need of 2026-12-03 (assistant analytics plan, C1 and C2): « Oui » / « Non »
// under the message count as an answer, once, with where it was given and the
// kind of the question, and nothing of the question itself
test('answering a question of the assistant under its message tells one inline answer of kind other', async ({
  app,
  browser,
  screen
}) => {
  const name = `Inline answer ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello')
  await bobIsTheAssistant({ app, browser, screen })
  await bobAsks(roomId, 'Shall I tell the others?')
  const sent = await signInConsenting({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen
    .getByTestId('message')
    .filter({ hasText: 'Shall I tell the others?' })
    .getByRole('button', { name: 'Yes' })
    .click({ timeout: 30_000 })

  const answers = (): Batch['events'] =>
    sent().filter(event => event.name === 'assistant_question_answered')
  await expect
    .poll(() => answers().length, { timeout: 15_000 })
    .toBeGreaterThan(0)
  expect(answers().length).toBe(1)
  const answer = answers()[0]?.properties as Record<string, unknown>
  expect(answer.answer).toBe('yes')
  expect(answer.input).toBe('pointer')
  expect(answer.surface).toBe('inline')
  expect(answer.kind).toBe('other')
  expect(JSON.stringify(answer)).not.toContain('Shall I tell the others?')
})

// Need of 2026-12-02: the time to the room list says where it goes, the start
// of the accounts, the wait for the Twake SSO (D511) or the first rooms. The
// four measures leave together, when the page is hidden
test('after consent, a page put away tells the time to the room list and the three durations it is made of', async ({
  app,
  browser,
  screen
}) => {
  const sent = await signInConsenting({ app, browser, screen })
  await expect(screen.getByTestId('room-row').first()).toBeVisible({
    timeout: 30_000
  })

  // The runner cannot put a tab away: the page is told it is hidden
  await browser.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden'
    })
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  })

  const valuesOf = (metric: string): number[] =>
    sent()
      .filter(event => event.name === 'performance_measured')
      .map(event => event.properties as { metric: string; value: number })
      .filter(properties => properties.metric === metric)
      .map(properties => properties.value)
  const parts = ['accounts_start', 'sso_wait', 'first_rooms']
  for (const metric of ['room_list', ...parts]) {
    await expect
      .poll(() => valuesOf(metric).length, { timeout: 15_000 })
      .toBe(1)
  }
  // Chat opened alone, not framed in Twake Space
  const flags = sent()
    .filter(event => event.name === 'performance_measured')
    .map(event => (event.properties as { isEmbedded: boolean }).isEmbedded)
  expect(flags.length).toBeGreaterThanOrEqual(4)
  expect(flags.every(flag => flag === false)).toBe(true)
  const values = parts.map(metric => valuesOf(metric)[0] ?? -1)
  for (const value of values) expect(value).toBeGreaterThanOrEqual(0)
  // Each is rounded on its own: 2 ms at most between the sum and the whole
  const sum = values.reduce((total, value) => total + value, 0)
  expect(Math.abs(sum - (valuesOf('room_list')[0] ?? -1))).toBeLessThan(3)

  // Shown again, as the checks that follow expect it
  await browser.evaluate(() => {
    Reflect.deleteProperty(document, 'visibilityState')
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))
  })
})
