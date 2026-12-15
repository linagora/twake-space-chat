import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobShowsHisEmail, createRoom } from './rooms'
import { OVERLAY, SPACE_PAGE, spacePage } from './space'
import { INTENT, routeTwakeServices } from './twakeServices'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// The composer of Twake Mail (twake-mail-frontend docs/cozy-intents.md):
// takes the new message, draws its own title and close button, then says
// the message was sent
const MAIL = `<!doctype html><html lang="en"><title>Twake Mail</title><body><main><script>
let started = false
window.addEventListener('message', event => {
  const data = event.data
  if (started || !data || data.type || !data.to) return
  started = true
  const main = document.querySelector('main')
  const heading = document.createElement('h1')
  heading.textContent = 'New message to ' + data.to.join(', ')
  const send = document.createElement('button')
  send.textContent = 'Send'
  send.onclick = () => parent.postMessage({ type: '${INTENT}:done', document: { status: 'sent' } }, '*')
  main.append(heading, send)
  parent.postMessage({ type: '${INTENT}:readyToUse' }, '*')
  parent.postMessage({ type: '${INTENT}:hideCross' }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></main></body></html>`

test('a user writes an e-mail to the author of a message in the composer of Twake Mail, without leaving Chat', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser, MAIL, [
    `window.TWAKE_MAIL_URL = 'https://mail.twake.test'`
  ])
  const stamp = String(Date.now())
  await createRoom(`Mail ${stamp}`, 'Who wants coffee?')
  await bobShowsHisEmail()
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Mail ${stamp}`)

  await screen
    .getByRole('button', { name: 'View the profile of bob' })
    .first()
    .click()
  // From the e-mail row of the card: the profile has no « More » (D646)
  await screen
    .getByTestId('profile-panel')
    .getByTestId('profile-email-send')
    .click({ timeout: 30_000 })

  // The stack sends the intent to Twake Mail, shown in a dialog of Chat
  const dialog = screen.getByTestId('mail-compose-dialog')
  const mail = browser.frameLocator(
    '[data-testid="mail-compose-picker"] iframe'
  )
  await expect(
    mail.getByRole('heading', { name: 'New message to bob@twake.test' })
  ).toBeVisible({ timeout: 30_000 })
  expect(JSON.parse(services.intent)).toMatchObject({
    data: { attributes: { action: 'CREATE', type: 'io.cozy.mails' } }
  })
  // Twake Mail closes it: Escape does not drop the message
  await browser.keyboard.press('Escape')
  await expect(dialog).toBeVisible()

  await mail.getByRole('button', { name: 'Send' }).click()

  await expect(screen.getByTestId('mail-compose-outcome')).toContainText(
    'E-mail sent'
  )
  await expect(screen.getByTestId('mail-compose-dialog')).toHaveCount(0)
})

// Reverses « inside Twake Space, the button keeps opening a new tab » (D65):
// the composer shows in the dialog, on the overlay of Twake Space (D111),
// its messages relayed (D158), as the picker of Drive. Not signed in to the
// stack yet, the button signs in as Drive does (hidden frame, then popup;
// Clément, 2026-11-11), then shows the composer
test('inside Twake Space, a user not yet signed in to the workplace writes an e-mail in the composer of Twake Mail, on the page of Twake Space, without a tab', async ({
  app,
  browser,
  screen
}) => {
  const services = await routeTwakeServices(browser, MAIL, [
    `window.TWAKE_MAIL_URL = 'https://mail.twake.test'`
  ])
  const stamp = String(Date.now())
  const roomId = await createRoom(`Mail in Space ${stamp}`, 'Who wants tea?')
  await bobShowsHisEmail()
  await browser.route(`**${SPACE_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: spacePage(roomId)
    })
  )
  // Signed in in this tab: the frame of Twake Space shares the session (D39)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open(SPACE_PAGE)
  const chat = browser.frameLocator('iframe[title="Chat"]')
  const overlay = browser.frameLocator(`iframe[name="${OVERLAY}"]`)
  await expect(chat.getByTestId('timeline')).toContainText('Who wants tea?', {
    timeout: 30_000
  })

  // A tab of Twake Mail the frame would open is recorded, not opened; the
  // popup of the SSO still opens
  await browser.evaluate(() => {
    const frame = document.querySelector<HTMLIFrameElement>(
      'iframe[title="Chat"]'
    )
    const view = frame?.contentWindow
    if (view) {
      const open = view.open.bind(view)
      view.open = (url?: string | URL, target?: string, features?: string) => {
        if (!String(url).startsWith('https://mail.twake.test')) {
          return open(url, target, features)
        }
        document.body.dataset.opened = String(url)
        return null
      }
    }
  })
  // No Drive first: the frame signs in to the Twake SSO on this click (D39)
  await chat
    .getByRole('button', { name: 'View the profile of bob' })
    .first()
    .click()
  await chat
    .getByTestId('profile-panel')
    .getByTestId('profile-email-send')
    .click({ timeout: 30_000 })

  // The stack sends the intent to Twake Mail, in the dialog on the overlay
  const dialog = overlay.getByTestId('mail-compose-dialog')
  const mail = overlay.frameLocator(
    '[data-testid="mail-compose-picker"] iframe'
  )
  await expect(
    mail.getByRole('heading', { name: 'New message to bob@twake.test' })
  ).toBeVisible({ timeout: 30_000 })
  // Signed in to the stack on the way: it took the ID token of the SSO
  expect(services.exchanged).toContain('"exchange_type":"app"')
  expect(JSON.parse(services.intent)).toMatchObject({
    data: { attributes: { action: 'CREATE', type: 'io.cozy.mails' } }
  })
  await expect(dialog).toBeVisible()
  await expect(chat.getByTestId('mail-compose-dialog')).toHaveCount(0)
  // Twake Space shows the whole overlay over its page
  await expect
    .poll(() =>
      browser.evaluate(() =>
        (window as unknown as { regions: unknown[] }).regions.at(-1)
      )
    )
    .toBe('full')
  expect(await browser.evaluate(() => document.body.dataset.opened)).toBe(
    undefined
  )
  expect(await browser.url()).toContain(SPACE_PAGE)

  await mail.getByRole('button', { name: 'Send' }).click()

  // Closed by Twake Mail, the overlay shows nothing again
  await expect(dialog).toHaveCount(0)
  await expect
    .poll(() =>
      browser.evaluate(() =>
        (window as unknown as { regions: unknown[] }).regions.at(-1)
      )
    )
    .toEqual([])
})

// Twake Mail takes its time: it takes the message, then waits for a button
// to say it is ready (`readyToUse`), so that the check is deterministic,
// never a sleep
const WAITING_MAIL = `<!doctype html><html lang="en"><title>Twake Mail</title><body><main><script>
let started = false
window.addEventListener('message', event => {
  const data = event.data
  if (started || !data || data.type || !data.to) return
  started = true
  const main = document.querySelector('main')
  const heading = document.createElement('h1')
  heading.textContent = 'New message to ' + data.to.join(', ')
  const ready = document.createElement('button')
  ready.textContent = 'Ready to use'
  ready.onclick = () => {
    parent.postMessage({ type: '${INTENT}:readyToUse' }, '*')
    parent.postMessage({ type: '${INTENT}:hideCross' }, '*')
  }
  main.append(heading, ready)
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></main></body></html>`

test('the skeleton of the composer shows the address until Twake Mail is ready, then goes', async ({
  app,
  browser,
  screen
}) => {
  await routeTwakeServices(browser, WAITING_MAIL, [
    `window.TWAKE_MAIL_URL = 'https://mail.twake.test'`
  ])
  const stamp = String(Date.now())
  await createRoom(`Mail skeleton ${stamp}`, 'Who wants coffee?')
  await bobShowsHisEmail()
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Mail skeleton ${stamp}`)

  await screen
    .getByRole('button', { name: 'View the profile of bob' })
    .first()
    .click()
  await screen
    .getByTestId('profile-panel')
    .getByTestId('profile-email-send')
    .click({ timeout: 30_000 })

  // Twake Mail has not said `readyToUse`: the skeleton, with the address, one
  // close button, and the box busy
  const skeleton = screen.getByTestId('mail-compose-skeleton')
  const mail = browser.frameLocator(
    '[data-testid="mail-compose-picker"] iframe'
  )
  await expect(mail.getByRole('heading')).toBeVisible({ timeout: 30_000 })
  await expect(skeleton).toBeVisible()
  await expect(skeleton).toContainText('bob@twake.test')
  await expect(screen.getByTestId('mail-compose-picker')).toHaveAttribute(
    'aria-busy',
    'true'
  )
  await expect(
    screen
      .getByTestId('mail-compose-dialog')
      .getByRole('button', { name: 'Close' })
  ).toHaveCount(1)

  // The skeleton covers the frame: Enter reaches its button
  await mail.getByRole('button', { name: 'Ready to use' }).press('Enter')

  await expect(skeleton).toHaveCount(0)
  await expect(screen.getByTestId('mail-compose-picker')).not.toHaveAttribute(
    'aria-busy',
    'true'
  )
})
