import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { aliceDirectRoomWithStranger } from './rooms'
import { DRIVE, routeTwakeServices } from './twakeServices'

const INTENT_ID = 'direct-chat-e2e'
const CLIENT_PATH = '/direct-chat-e2e'
const SERVICE_PATH = `/intents?intent=${INTENT_ID}`

test('a Twake intent opens and sends a message in the existing direct conversation', async ({
  app,
  browser,
  screen
}) => {
  const { roomId, strangerId } = await aliceDirectRoomWithStranger()
  await routeTwakeServices(browser)
  await signIn({ app, browser, screen })
  const origin = await browser.evaluate(() => window.location.origin)

  await browser.route(`${DRIVE}/intents/${INTENT_ID}*`, route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: {
        'access-control-allow-origin': origin,
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, OPTIONS'
      },
      json: {
        data: {
          id: INTENT_ID,
          attributes: {
            action: 'OPEN',
            type: 'io.cozy.chat.conversations',
            client: origin,
            frameAncestors: [origin],
            services: [{ href: `${origin}${SERVICE_PATH}` }]
          }
        }
      }
    })
  )
  await browser.route(`**${CLIENT_PATH}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><html lang="en"><title>Chat intent client</title>
<body><main><h1>Chat intent client</h1><p id="result"></p>
<script>
const frame = document.createElement('iframe')
frame.title = 'Chat'
frame.allow = 'camera; microphone; clipboard-write'
frame.style.cssText = 'border:0;width:min(100%,600px);height:78vh'
window.addEventListener('message', event => {
  if (event.source !== frame.contentWindow || event.origin !== location.origin) return
  if (event.data?.type === 'intent-${INTENT_ID}:ready') {
    event.source.postMessage(${JSON.stringify({ userId: strangerId })}, event.origin)
  }
  if (event.data?.type === 'intent-${INTENT_ID}:done') {
    document.querySelector('#result').textContent = 'Chat closed'
    frame.remove()
  }
})
frame.src = '${SERVICE_PATH}'
document.querySelector('main').appendChild(frame)
</script></main></body></html>`
    })
  )
  await app.open(CLIENT_PATH)

  const chat = browser.frameLocator('iframe[title="Chat"]')
  const composer = chat.getByTestId('composer-input')
  const message = `Hello from the chat intent ${String(Date.now())}`
  await expect(composer).toBeVisible({ timeout: 30_000 })
  await expect(chat.getByTestId('room-list')).toHaveCount(0)
  await expect(chat.getByTestId('back-to-list')).toHaveCount(0)
  await expect(chat.getByTestId('header-search')).toBeVisible()
  await expect(chat.getByTestId('start-call')).toBeVisible()
  await expect(chat.getByTestId('composer-voice')).toBeEnabled()
  await chat.getByTestId('start-call').click()
  const preCall = chat.getByTestId('pre-call-dialog')
  await expect(preCall).toBeVisible()
  await preCall.getByRole('button', { name: 'Close', exact: true }).click()
  await composer.fill(message)
  await composer.press('Enter')
  await expect(chat.getByText(message, { exact: true })).toBeVisible()
  await expectNoAxeViolations(browser)

  await chat.getByTestId('direct-chat-intent-close').click()
  await expect(screen.getByText('Chat closed')).toBeVisible()

  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByText(message, { exact: true })).toBeVisible()
})
