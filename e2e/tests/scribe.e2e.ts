import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'
import { INTENT, routeTwakeServices } from './twakeServices'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// The scribe of Twake Assistant (twake-assistant docs/assistant-intent.md):
// says it is ready, takes the text, and gives an answer for « replace »
const SCRIBE = `<!doctype html><html lang="en"><title>Assistant</title><body><main><script>
let started = false
window.addEventListener('message', event => {
  const data = event.data
  if (started || !data || data.type || !data.answerActions) return
  started = true
  const main = document.querySelector('main')
  const text = document.createElement('p')
  text.textContent = 'Working on ' + data.content + ' with ' + data.suggestions[0].prompt
  const button = document.createElement('button')
  button.textContent = data.answerActions[0].label
  button.onclick = () => parent.postMessage({ type: '${INTENT}:result', result: {
    answerAction: data.answerActions[0].name, text: 'Hello everyone.', format: 'markdown'
  } }, '*')
  main.append(text, button)
  parent.postMessage({ type: '${INTENT}:readyToUse' }, '*')
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></main></body></html>`

test('a user corrects their message with the Scribe of Twake Assistant', async fixtures => {
  const { browser, screen } = fixtures
  const services = await routeTwakeServices(browser, SCRIBE)

  const name = `Scribe ${String(Date.now())}`
  await createRoom(name, 'Who comes tomorrow?')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const input = screen.getByTestId('composer-input')
  await input.fill('helo every one')
  // The options of the Scribe take the place of the formats
  await screen.getByTestId('composer-formatting-toggle').click()
  await screen.getByTestId('scribe-toggle').click()
  // On one line while the formats fold: the composer keeps its height and
  // the page does not jump
  expect(
    await browser.evaluate(
      () =>
        document
          .querySelector('[data-testid="scribe"]')
          ?.getBoundingClientRect().height
    )
  ).toBeLessThan(40)
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()
  // Signed in to the Twake SSO with the page (D64): the scribe opens at once
  await screen.getByTestId('scribe-correct-grammar').click()

  const scribe = browser.frameLocator('[data-testid="scribe-picker"] iframe')
  await expect(scribe.getByRole('main')).toContainText(
    'Working on helo every one with correct-grammar',
    { timeout: 30_000 }
  )
  // The stack took the ID token of the SSO in exchange for its own
  expect(services.exchanged).toContain('"exchange_type":"app"')
  await scribe.getByRole('button', { name: 'Replace the message' }).click()

  await expect(screen.getByTestId('scribe-dialog')).toBeHidden()
  await expect(input).toHaveValue('Hello everyone.')
})
