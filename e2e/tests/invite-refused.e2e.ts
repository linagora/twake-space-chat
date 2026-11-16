// An invitation the server refuses (federation denied with the invitee's
// server): an error toast says why, and « Add members » stays open so the
// choice can be changed. The stack has no denied server, so the invite request
// is answered here as Synapse answers it (403 M_FORBIDDEN, FederationDeniedError).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoomAlone } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('an invitation refused by federation shows an error toast and keeps the dialog open', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Invite refused ${String(Date.now())}`
  await createRoomAlone(name, 'Who joins us?')
  // The page runs the client, as without a shared worker: the routes of the
  // page do not see the requests of a shared worker
  await browser.addInitScript(() => {
    Reflect.deleteProperty(window, 'SharedWorker')
  })
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const panel = await showRoomInfo(fixtures)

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
    .filter({ hasText: '@bob:localhost' })
  await expect(bob).toBeVisible({ timeout: 30_000 })
  await bob.click()
  const submit = screen.getByTestId('add-members-submit')
  await submit.click()

  await expect(
    screen.getByText(
      'Unable to invite this user. Communication between your servers is restricted.'
    )
  ).toBeVisible({ timeout: 30_000 })
  // The dialog stays, bob still checked: the user can uncheck him or close
  await expect(submit).toBeVisible()
  await expect(bob).toBeChecked()
  await expectNoAxeViolations(browser)
})
