import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoomAlone } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('an invitation refused by federation shows an error toast and keeps the dialog open', async ({
  app,
  browser,
  screen
}) => {
  const name = `Invite refused ${String(Date.now())}`
  await createRoomAlone(name, 'Who joins us?')
  await browser.addInitScript(() => {
    Reflect.deleteProperty(window, 'SharedWorker')
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const panel = await showRoomInfo({ screen })

  await browser.route('**/_matrix/client/*/rooms/*/invite', route => {
    if (route.request().method() === 'OPTIONS') {
      return route.fulfill({
        status: 204,
        headers: {
          'access-control-allow-origin': '*',
          'access-control-allow-headers': '*',
          'access-control-allow-methods': 'POST'
        }
      })
    }
    return route.fulfill({
      status: 403,
      contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*' },
      body: JSON.stringify({
        errcode: 'M_FORBIDDEN',
        error: 'Federation denied with x.'
      })
    })
  })

  await panel.getByTestId('invite-member').click()
  await screen.getByPlaceholder('Search contacts').fill('bob')
  const bob = screen
    .getByTestId('add-member-option')
    .filter({ hasText: '@bob' })
  await expect(bob).toBeVisible({ timeout: 30_000 })
  await bob.click()
  const submit = screen.getByTestId('add-members-submit')
  await submit.click()

  await expect(
    screen.getByText(
      'Unable to invite this user. Communication between your servers is restricted.'
    )
  ).toBeVisible({ timeout: 30_000 })
  await expect(submit).toBeVisible()
  await expect(bob).toBeChecked()
  await expectNoAxeViolations(browser)
})
