import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { aliceMarksDirectWithBob, createRoom } from './rooms'
import { routeTwakeServices } from './twakeServices'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user corrects their message with the Scribe of Twake Assistant', async fixtures => {
  const { browser, screen } = fixtures
  const services = await routeTwakeServices(browser)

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
  // Signed in to the Twake SSO with the page (D64): the text is rewritten
  // at once, without a dialog
  await screen.getByTestId('scribe-correct-grammar').click()
  await expect(input).toHaveValue('Hello everyone.')
  // The stack took the ID token of the SSO in exchange for its own
  expect(services.exchanged).toContain('"exchange_type":"app"')
  expect(services.asked).toContain('helo every one')
  expect(services.asked).toContain('Correct the grammar')
})

test('no Scribe in a private encrypted conversation', async fixtures => {
  const { screen } = fixtures
  await routeTwakeServices(fixtures.browser)
  const name = `Scribe private ${String(Date.now())}`
  const roomId = await createRoom(name, 'Just between us', [], {
    encrypted: true
  })
  await aliceMarksDirectWithBob(roomId)
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await screen.getByTestId('composer-input').fill('helo')
  await screen.getByTestId('composer-formatting-toggle').click()
  await expect(screen.getByTestId('composer-formatting')).toBeVisible()
  await expect(screen.getByTestId('scribe-toggle')).toHaveCount(0)
})
