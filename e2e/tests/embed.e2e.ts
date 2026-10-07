import { afterEach, test } from '@e2e-dev/web'
import { credentials, expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/**
 * The Chat tab of Twake Space (D39, ADR 010): a page that frames the embed
 * route of a room. Served here on the origin of the app, the dev server
 * sends no frame-ancestors (the image does, docker/nginx/embed-headers.conf)
 */
const SPACE_PAGE = '/twake-space-e2e/chat'
const APP = process.env.E2E_APP_URL ?? 'http://127.0.0.1:3100'
const SSO_REDIRECT =
  'http://127.0.0.1:8008/_matrix/client/v3/login/sso/redirect/**'

type Fixtures = Parameters<Parameters<typeof test>[1]>[0]

/**
 * A login token of alice from the whole SSO of Synapse, in the page: the
 * identity provider of the stack (Dex) keeps no session, so a frame can
 * never sign in silently there. The tests below hand this token over as an
 * identity provider with a session would, through the SSO of Synapse.
 */
async function aliceLoginToken({ browser, screen }: Fixtures): Promise<string> {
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

/** Synapse sends the SSO back at once, with `token`, to the URL asked. */
const signedInAtSso =
  (token: string) =>
  (route: {
    request: { url: string }
    fulfill: (r: object) => Promise<void>
  }) => {
    const back = new URL(
      new URL(route.request.url).searchParams.get('redirectUrl') ?? ''
    )
    back.searchParams.set('loginToken', token)
    return route.fulfill({ status: 302, headers: { location: back.href } })
  }
/** The name Twake Space gives the frame (`<name>:overlay` is its overlay) */
const FRAME = 'twake-embed-chat'
/**
 * Twake Space greets the frame on each of its loads (`twake-embed:hello`),
 * and in answer to its `twake-embed:ready` (the app may boot after the load).
 * It records what the frame reports
 * (`twake-embed:path`); the frame owns no history entry, so the page must
 * not grow one.
 */
const spacePage = (roomId: string): string =>
  `<!doctype html><html lang="en"><title>Twake Space</title>
<script>
  window.paths = []
  const hello = target => target.postMessage({ type: 'twake-embed:hello' }, location.origin)
  addEventListener('message', event => {
    if (event.origin === location.origin && event.data?.type === 'twake-embed:ready' && event.source) hello(event.source)
    if (event.origin === location.origin && event.data?.type === 'twake-embed:path') window.paths.push(event.data)
  })
</script>
<body style="margin:0"><main><h1>Space</h1>
<iframe name="${FRAME}" title="Chat" style="border:0;width:100vw;height:90vh"
  sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads"
  allow="clipboard-read; clipboard-write; fullscreen"
  onload="hello(this.contentWindow)"
  src="/embed/rooms/${encodeURIComponent(roomId)}"></iframe></main></body></html>`

test('Twake Space frames the chat of a space: messages, composer, info panel', async fixtures => {
  const { app, browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Embedded ${stamp}`
  const roomId = await createRoom(name, `framed ${stamp}`)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  // Signed in in this tab: the frames of Twake Space share its session (D16)
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByTestId('timeline')).toContainText(`framed ${stamp}`, {
    timeout: 30_000
  })
  // The room alone: no frame of Chat, no room list, no call
  await expect(chat.getByRole('banner')).toHaveCount(0)
  await expect(chat.getByTestId('room-list')).toHaveCount(0)
  await expect(
    chat.getByRole('navigation', { name: 'Conversations' })
  ).toHaveCount(0)
  await expect(chat.getByTestId('header-search')).toHaveCount(0)
  // Twake Space shows the name; screen readers still read it
  await expect(chat.getByRole('heading', { level: 1, name })).toBeAttached()

  await chat.getByTestId('composer-input').fill(`from the space ${stamp}`)
  await chat.getByTestId('composer-send').click()
  await expect(chat.getByTestId('timeline')).toContainText(
    `from the space ${stamp}`
  )

  // The info panel of the mockup, behind the button at the top right
  await chat.getByRole('button', { name: 'Show room info' }).click()
  await expect(chat.getByRole('complementary')).toContainText(name)
  // The page of Twake Space never moved: the frame did it all
  expect(await browser.url()).toContain(SPACE_PAGE)
})

test('the frame reports its path and never adds a history entry', async fixtures => {
  const { app, browser } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Embedded path ${stamp}`, `path ${stamp}`)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  // Signed in in this tab first, as above: the frame takes this session (D16)
  await signIn(fixtures)
  await expect(fixtures.screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator(`iframe[name="${FRAME}"]`)
  await expect(chat.getByTestId('timeline')).toContainText(`path ${stamp}`, {
    timeout: 30_000
  })

  // The first URL of the frame, reported as a replace
  const reported = (): Promise<{ resourceId: string; path: string }[]> =>
    browser.evaluate(
      () =>
        (window as unknown as { paths: { resourceId: string; path: string }[] })
          .paths
    )
  await expect
    .poll(async () => (await reported()).at(0)?.resourceId)
    .toBe(roomId)
  const historyLength = await browser.evaluate(() => window.history.length)

  // Twake Space asks for a person in the room: the frame follows in place,
  // reports it, and the page keeps the same history
  await browser.evaluate((id: string) => {
    const frame = document.querySelector('iframe')
    frame?.contentWindow?.postMessage(
      {
        type: 'twake-embed:navigate',
        resourceId: id,
        path: '?user=%40bob%3Alocalhost'
      },
      location.origin
    )
  }, roomId)
  await expect(chat.getByTestId('profile-panel')).toBeVisible({
    timeout: 30_000
  })
  // A router that pushes (a thread, a profile) is turned into a replace
  await browser.evaluate(() => {
    document
      .querySelector('iframe')
      ?.contentWindow?.history.pushState(null, '', '?thread=%24none')
  })
  await expect
    .poll(async () => (await reported()).at(-1)?.path)
    .toBe('?thread=%24none')
  expect(await browser.evaluate(() => window.history.length)).toBe(
    historyLength
  )
})

test('without a session, the frame offers to sign in and stays on its page', async fixtures => {
  const { app, screen, browser } = fixtures
  const roomId = await createRoom(
    `Embedded signed out ${String(Date.now())}`,
    'hello'
  )
  // No session at the identity provider of the stack: the silent sign-in
  // gets no answer, and the button opens the popup
  await app.open(`/embed/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
  expect(await browser.url()).toContain('/embed/rooms/')
})

test('the frame signs in by itself, in a hidden frame, without leaving its page', async fixtures => {
  const { app, browser } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Embedded silent ${stamp}`, `silent ${stamp}`)
  const token = await aliceLoginToken(fixtures)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  await browser.route(SSO_REDIRECT, signedInAtSso(token))

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByTestId('timeline')).toContainText(`silent ${stamp}`, {
    timeout: 30_000
  })
  expect(await browser.url()).toContain(SPACE_PAGE)
})

test('when the silent sign-in gets no answer, the popup signs the frame in', async fixtures => {
  const { app, browser } = fixtures
  const stamp = String(Date.now())
  const roomId = await createRoom(`Embedded popup ${stamp}`, `popup ${stamp}`)
  const token = await aliceLoginToken(fixtures)
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  // The hidden frame meets the portal of the identity provider, which waits
  // for the user; the popup, opened after, comes back signed in
  let asked = 0
  await browser.route(SSO_REDIRECT, route => {
    asked += 1
    return asked === 1
      ? route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: '<!doctype html><title>Portal</title>'
        })
      : signedInAtSso(token)(route)
  })

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await chat.getByTestId('sign-in').click({ timeout: 30_000 })
  await expect(chat.getByTestId('timeline')).toContainText(`popup ${stamp}`, {
    timeout: 30_000
  })
  expect(asked).toBe(2)
})
