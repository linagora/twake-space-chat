import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

type Fixtures = Parameters<Parameters<typeof test>[1]>[0]

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const HOMESERVER = 'http://127.0.0.1:8008'
// The Twake SSO and Twake Drive are outside the stack: answered here, as
// the real ones answer (twake-drive docs/file-picker-intent.md)
const SSO = 'https://sso.twake.test'
// The stack of the workplace serves the API; the Drive app, the picker
const DRIVE = 'https://alice.twake.test'
const DRIVE_APP = 'https://alice-drive.twake.test'
const INTENT = 'intent-e2e'
const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, content-type',
  'access-control-allow-methods': 'GET, POST'
}

/** A JWT the client reads but does not verify (it came over TLS). */
const idToken = (): string => {
  const part = (value: object): string =>
    Buffer.from(JSON.stringify(value)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  return [
    part({ alg: 'RS256', typ: 'JWT', kid: 'e2e' }),
    part({
      iss: SSO,
      aud: 'twake-chat',
      sub: 'alice',
      email: 'alice@twake.test',
      iat: now,
      exp: now + 3600
    }),
    'c2lnbmF0dXJl'
  ].join('.')
}

// The picker of Drive: says it is ready, takes its options, gives a file
const PICKER = `<!doctype html><html lang="en"><title>Drive</title><body><script>
window.addEventListener('message', event => {
  const label = event.data && event.data.downloadLink && event.data.downloadLink.label
  document.body.textContent = 'Picked with ' + label
  parent.postMessage({ type: '${INTENT}:done', document: [{
    id: 'f1', name: 'report.txt', size: 5, mimeType: 'text/plain',
    downloadLink: '${DRIVE}/files/download/f1'
  }] }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></body></html>`

/**
 * The Twake SSO (signed in already: straight back with a code), the stack
 * of the workplace and the picker of its Drive app, as the real ones answer.
 */
async function routeTwakeServices(
  browser: Fixtures['browser']
): Promise<{ exchanged: string }> {
  const services = { exchanged: '' }
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        `window.HOMESERVER_URL = '${HOMESERVER}'`,
        `window.TWAKE_DRIVE_URL = 'https://{workplaceFqdn.localpart}.twake.test'`,
        `window.SSO_URL = '${SSO}'`,
        `window.SSO_CLIENT_ID = 'twake-chat'`
      ].join('\n')
    })
  )
  await browser.route(`${SSO}/**`, async route => {
    const url = new URL(route.request.url)
    if (url.pathname === '/.well-known/openid-configuration') {
      await route.fulfill({
        status: 200,
        headers: cors,
        json: {
          issuer: SSO,
          authorization_endpoint: `${SSO}/auth`,
          token_endpoint: `${SSO}/token`,
          userinfo_endpoint: `${SSO}/userinfo`,
          jwks_uri: `${SSO}/keys`,
          response_types_supported: ['code'],
          code_challenge_methods_supported: ['S256'],
          id_token_signing_alg_values_supported: ['RS256']
        }
      })
    } else if (url.pathname === '/auth') {
      // Signed in at the SSO already: straight back with a code
      const back = new URL(url.searchParams.get('redirect_uri') ?? '')
      back.searchParams.set('code', 'e2e-code')
      back.searchParams.set('state', url.searchParams.get('state') ?? '')
      await route.fulfill({ status: 302, headers: { location: back.href } })
    } else if (url.pathname === '/token') {
      await route.fulfill({
        status: 200,
        headers: cors,
        json: {
          access_token: 'sso-access',
          token_type: 'Bearer',
          expires_in: 3600,
          id_token: idToken()
        }
      })
    } else {
      await route.fulfill({
        status: 200,
        headers: cors,
        json: {
          sub: 'alice',
          email: 'alice@twake.test',
          workplaceFqdn: 'alice.twake.test'
        }
      })
    }
  })
  await browser.route(`${DRIVE_APP}/**`, route =>
    route.fulfill({ status: 200, contentType: 'text/html', body: PICKER })
  )
  await browser.route(`${DRIVE}/**`, async route => {
    const url = new URL(route.request.url)
    if (url.pathname === '/auth/token_exchange') {
      services.exchanged = route.request.postData ?? ''
      await route.fulfill({
        status: 200,
        headers: cors,
        json: { access_token: 'drive-access', token_type: 'bearer' }
      })
    } else if (url.pathname === '/intents') {
      await route.fulfill({
        status: 200,
        headers: cors,
        json: {
          data: {
            id: INTENT.replace('intent-', ''),
            attributes: {
              services: [{ href: `${DRIVE_APP}/pick?intent=e2e` }]
            }
          }
        }
      })
    } else {
      await route.fulfill({
        status: 200,
        headers: cors,
        contentType: 'text/plain',
        body: 'hello'
      })
    }
  })

  return services
}

test('a user adds a file from Twake Drive, signing in to the Twake SSO on the way', async fixtures => {
  const { browser, screen } = fixtures
  const services = await routeTwakeServices(browser)

  const name = `Drive ${String(Date.now())}`
  const roomId = await createRoom(name, 'Send me the report')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  // The first time, through the Twake SSO; back in the room, Drive opens
  await screen.getByTestId('composer-drive').click()
  const dialog = screen.getByTestId('attachment-dialog')
  await expect(dialog).toContainText('report.txt', { timeout: 30_000 })
  // Drive took the ID token of the SSO in exchange for its own
  expect(services.exchanged).toContain('"exchange_type":"app"')
  await screen.getByTestId('attachment-send').click()

  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).body, {
      timeout: 30_000
    })
    .toBe('report.txt')
  expect((await bobReadsLastContent(roomId)).msgtype).toBe('m.file')
})

test('inside Twake Space, Drive signs in through a popup and the frame stays', async fixtures => {
  const { app, browser } = fixtures
  const services = await routeTwakeServices(browser)
  const name = `Drive embedded ${String(Date.now())}`
  const roomId = await createRoom(name, 'Send me the report')
  const space = '/twake-space-e2e/drive'
  await browser.route(`**${space}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><html lang="en"><title>Twake Space</title><body style="margin:0"><main><h1>Space</h1><iframe title="Chat" style="border:0;width:100vw;height:90vh" sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms allow-modals allow-downloads" src="/embed/rooms/${encodeURIComponent(roomId)}"></iframe></main></body></html>`
    })
  )
  // Signed in in this tab: the frame of Twake Space shares the session (D39)
  await signIn(fixtures)
  await expect(fixtures.screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await app.open(space)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByTestId('timeline')).toContainText(
    'Send me the report',
    {
      timeout: 30_000
    }
  )

  // The SSO in a popup: the code comes back to the frame, which never moved
  await chat.getByTestId('composer-drive').click()
  const dialog = chat.getByTestId('attachment-dialog')
  await expect(dialog).toContainText('report.txt', { timeout: 30_000 })
  expect(services.exchanged).toContain('"exchange_type":"app"')
  expect(await browser.url()).toContain(space)
  await chat.getByTestId('attachment-send').click()
  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).body, {
      timeout: 30_000
    })
    .toBe('report.txt')
})
