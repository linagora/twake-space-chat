import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { login } from './rooms'

/** Bob in Alice's address book at ToM (the stack lists no organisation). */
async function bobInAliceAddressBook(): Promise<void> {
  const token = await login('alice')
  await fetch('http://127.0.0.1:3001/_twake/addressbook', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({
      contacts: [{ mxid: '@bob:localhost', display_name: 'bob' }]
    })
  })
}

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user finds a contact in the address book and writes to them', async fixtures => {
  const { screen } = fixtures
  await bobInAliceAddressBook()
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('rail-contacts').click()
  const list = screen.getByTestId('contacts')
  const bob = screen.getByTestId('contact').filter({ hasText: 'bob' })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })

  // The search keeps the contacts that match, the letters typed in bold
  await screen.getByTestId('contacts-search').fill('bo')
  await expect(bob.first().getByTestId('highlight').first()).toHaveText(/bo/i)
  await expect(list).not.toContainText('alice@twake.test')

  // A contact opens the direct conversation with them
  await bob.first().click()
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  await expect(screen.getByTestId('rail-discussions')).toHaveAttribute(
    'aria-current',
    'page'
  )
})
