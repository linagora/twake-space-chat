// Saved messages (DECISION.md D59): a message saved from its menu shows in the
// activity view, a click opens it, and it can be removed.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user saves a message, finds it in the activity view, opens it, then unsaves it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Saved ${stamp}`
  await createRoom(name, `Keep ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({
    hasText: `Keep ${stamp}`
  })

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-save').click()

  await screen.getByTestId('nav-activity').click()
  await screen.getByTestId('activity-filter-saved').click()
  const row = screen.getByTestId('saved-message').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(row).toContainText(`Keep ${stamp}`)

  await row.getByRole('button').first().click()
  await expect(screen.getByTestId('timeline')).toContainText(`Keep ${stamp}`)

  await screen.getByTestId('nav-chat').click()
  await screen.getByTestId('nav-activity').click()
  await screen.getByTestId('activity-filter-saved').click()
  await row.getByTestId('saved-unsave').click()
  await expect(row).toHaveCount(0)
})

// Nobody found the saved messages (Bob, 2026-11-09): the toast of a save
// leads there, « Saved » already chosen
test('a user saves a message and its toast « View » lists it under Saved', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Toast ${stamp}`
  await createRoom(name, `Find ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen.getByTestId('message').filter({
    hasText: `Find ${stamp}`
  })

  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByTestId('message-save').click()
  await screen.getByRole('button', { name: 'View', exact: true }).click()

  await expect(screen.getByTestId('activity-filter-saved')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  const row = screen.getByTestId('saved-message').filter({ hasText: name })
  await expect(row).toBeVisible({ timeout: 30_000 })
  await expect(row).toContainText(`Find ${stamp}`)
  // The room stays open beside the Activity (D285)
  await expect(screen.getByTestId('timeline')).toContainText(`Find ${stamp}`)
})
