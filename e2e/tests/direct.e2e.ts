import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user picks a person, sees what they typed in bold, and starts the conversation on « Create »', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The page of a person to pick stays at its address; the Create page
  // lists the contacts instead (D187)
  await fixtures.app.open('/new/direct')
  await expect(screen.getByTestId('create-submit')).toBeDisabled()
  const field = screen.getByTestId('create-person')
  await field.fill('bo')
  const bob = screen.getByTestId('person-option').filter({ hasText: 'bob' })
  await expect(bob.first()).toBeVisible({ timeout: 30_000 })
  // The letters typed show in bold in each result
  await expect(bob.first().getByTestId('highlight').first()).toHaveText(/^bo$/i)
  await bob.first().click()

  // Picking is not creating: the page waits for « Create »
  await expect(field).toHaveValue(/bob/i)
  await expect(screen.getByTestId('create-submit')).toBeEnabled()
  await screen.getByTestId('create-submit').click()
  await expect(screen.getByTestId('create-person')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toBeVisible({
    timeout: 30_000
  })
  // A direct conversation has no badge on the avatar: it is the person
  await expect
    .poll(() =>
      fixtures.browser.evaluate(() => {
        const row = document.querySelector(
          '[data-testid="room-row"][aria-current="page"]'
        )
        return row
          ? row.querySelector('[data-testid="room-kind-badge"]') === null
          : null
      })
    )
    .toBe(true)
})

test('starting a conversation with someone twice opens the same room', async fixtures => {
  const { screen, browser } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  const startWithBob = async () => {
    await screen.getByTestId('create-room').click()
    await screen.getByTestId('create-search').fill('bo')
    const bob = screen.getByTestId('create-contact').filter({ hasText: 'bob' })
    await expect(bob.first()).toBeVisible({ timeout: 30_000 })
    await bob.first().click()
    await expect(screen.getByTestId('create-hub')).toHaveCount(0)
    await expect(screen.getByTestId('composer-input')).toBeVisible({
      timeout: 30_000
    })
  }

  await startWithBob()
  const rooms = screen.getByTestId('room-row')
  await expect(rooms.first()).toBeVisible()
  const count = await rooms.count()
  const url = await browser.url()

  await startWithBob()
  expect(await browser.url()).toBe(url)
  await expect(rooms).toHaveCount(count)
})
