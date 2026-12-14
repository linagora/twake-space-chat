import { type test } from '@e2e-dev/web'

type Fixtures = Parameters<Parameters<typeof test>[1]>[0]

const HOMESERVER = 'http://127.0.0.1:8008'
// The Twake SSO and the Twake workplace are outside the stack: answered here, as
// the real ones answer (twake-drive docs/file-picker-intent.md)
const SSO = 'https://sso.twake.test'
// The stack of the workplace serves the API; the Drive app, the picker
export const DRIVE = 'https://alice.twake.test'
const DRIVE_APP = 'https://alice-drive.twake.test'
// The Home of the workplace, where the bar of the platform (D64) leads
export const HOME_APP = 'https://alice-home.twake.test/'
export const INTENT = 'intent-e2e'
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
export const PICKER = `<!doctype html><html lang="en"><title>Drive</title><body><script>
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

// The picker of Drive when the user presses « Send a link » (D200): the
// public link of the file, offered only when Chat asked for that button
export const LINK_PICKER = `<!doctype html><html lang="en"><title>Drive</title><body><script>
window.addEventListener('message', event => {
  const label = event.data && event.data.sharingLink && event.data.sharingLink.label
  if (!label) return
  document.body.textContent = 'Picked with ' + label
  parent.postMessage({ type: '${INTENT}:done', document: [{
    id: 'f2', name: 'plans.pdf', size: 5, mimeType: 'application/pdf',
    sharingLink: '${DRIVE}/public?sharecode=plans'
  }] }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></body></html>`

// Twake Assistant (twake-assistant docs/assistant-intent.md): says it is
// ready, takes its data (the text of the room, the chips, the answer button),
// shows the text and the chips as it does, answers a chip with a text, and
// hands it back on the answer button, as often as it is pressed. A chip
// without a label is drawn with its name, as the real one does.
export const ASSISTANT = `<!doctype html><html lang="en"><title>Assistant</title><body><main><script>
let started = false
window.addEventListener('message', event => {
  const data = event.data
  if (started || !data || data.type || data.content === undefined) return
  started = true
  const main = document.querySelector('main')
  const heading = document.createElement('h1')
  heading.textContent = 'Twake Assistant'
  const content = document.createElement('pre')
  content.setAttribute('data-testid', 'assistant-content')
  content.textContent = data.content
  main.append(heading, content)
  for (const chip of data.suggestions || []) {
    const button = document.createElement('button')
    button.setAttribute('data-testid', 'assistant-chip')
    button.textContent = chip.label || chip.name
    button.onclick = () => {
      const answer = document.createElement('p')
      answer.setAttribute('data-testid', 'assistant-answer')
      answer.textContent = 'Answer: ' + (chip.message || chip.name)
      const action = (data.answerActions || [])[0]
      main.append(answer)
      if (action) {
        const insert = document.createElement('button')
        insert.setAttribute('data-testid', 'assistant-insert')
        insert.textContent = action.label || action.name
        insert.onclick = () => parent.postMessage({ type: '${INTENT}:result', result: {
          answerAction: action.name, text: answer.textContent, format: 'markdown'
        } }, '*')
        main.append(insert)
      }
    }
    main.append(button)
  }
  parent.postMessage({ type: '${INTENT}:readyToUse' }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></main></body></html>`

/**
 * The Twake SSO (signed in already: straight back with a code), the stack
 * of the workplace and the page of the app that serves its intent (the
 * picker of Drive, the scribe of the assistant), as the real ones answer.
 */
export async function routeTwakeServices(
  browser: Fixtures['browser'],
  servicePage = PICKER,
  /** More lines of `.env.js` (`window.TWAKE_MAIL_URL = …`). */
  env: readonly string[] = []
): Promise<{
  exchanged: string
  asked: string
  intent: string
  ssoDelayMs: number
  /** How the stack answers the next intents: 200, or a failure. */
  intentStatus: number
}> {
  const services = {
    exchanged: '',
    asked: '',
    intent: '',
    ssoDelayMs: 0,
    intentStatus: 200
  }
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        `window.HOMESERVER_URL = '${HOMESERVER}'`,
        `window.TWAKE_DRIVE_URL = 'https://{workplaceFqdn.localpart}.twake.test'`,
        `window.SSO_URL = '${SSO}'`,
        `window.SSO_CLIENT_ID = 'twake-chat'`,
        ...env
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
      await new Promise(resolve => setTimeout(resolve, services.ssoDelayMs))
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
    route.fulfill({ status: 200, contentType: 'text/html', body: servicePage })
  )
  await browser.route(`${DRIVE}/**`, async route => {
    const url = new URL(route.request.url)
    if (url.pathname === '/auth/token_exchange') {
      services.exchanged = route.request.postData ?? ''
      await route.fulfill({
        status: 200,
        headers: cors,
        // What twake-sdk needs to refresh it later
        json: {
          access_token: 'drive-access',
          token_type: 'bearer',
          refresh_token: 'drive-refresh',
          client_id: 'chat-client',
          client_secret: 'chat-secret'
        }
      })
    } else if (url.pathname === '/apps/') {
      // What the bar of the platform asks: the apps, with Home
      await route.fulfill({
        status: 200,
        headers: cors,
        json: {
          data: [
            {
              id: 'io.cozy.apps/home',
              type: 'io.cozy.apps',
              attributes: { slug: 'home', name: 'Home', state: 'ready' },
              links: { related: HOME_APP }
            }
          ]
        }
      })
    } else if (url.pathname === '/settings/flags') {
      await route.fulfill({
        status: 200,
        headers: cors,
        json: {
          data: {
            id: 'io.cozy.settings.flags',
            type: 'io.cozy.settings',
            attributes: {}
          }
        }
      })
    } else if (url.pathname === '/ai/v1/chat/completions') {
      // The AI of the stack, for the Scribe (D53)
      services.asked = route.request.postData ?? ''
      await route.fulfill({
        status: 200,
        headers: cors,
        json: { choices: [{ message: { content: 'Hello everyone.' } }] }
      })
    } else if (url.pathname === '/intents') {
      services.intent = route.request.postData ?? ''
      if (services.intentStatus !== 200) {
        await route.fulfill({
          status: services.intentStatus,
          headers: cors,
          json: { errors: [{ status: String(services.intentStatus) }] }
        })
        return
      }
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
