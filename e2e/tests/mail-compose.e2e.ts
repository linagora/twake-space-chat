import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobShowsHisEmail, createRoom } from './rooms'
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

test('a user writes an e-mail to the author of a message in the composer of Twake Mail, without leaving Chat', async fixtures => {
  const { browser, screen } = fixtures
  const services = await routeTwakeServices(browser, MAIL, [
    `window.TWAKE_MAIL_URL = 'https://mail.twake.test'`
  ])
  const stamp = String(Date.now())
  await createRoom(`Mail ${stamp}`, 'Who wants coffee?')
  await bobShowsHisEmail()
  await signIn(fixtures)
  await openRoom(fixtures, `Mail ${stamp}`)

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
