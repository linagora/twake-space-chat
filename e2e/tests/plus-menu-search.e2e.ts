// The « + » menu with search (need of Clément, 2026-12-16): « + » opens the
// actions above the composer and becomes « Close »; the field becomes the
// search, the draft waits and comes back, nothing of the search is sent.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the « + » searches its actions, keeps the draft and sends nothing', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Plus search ${stamp}`
  const draft = `draft ${stamp}`
  await createRoom(name, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('composer-input').fill(draft)

  await screen.getByTestId('composer-attach').click()
  await expect(screen.getByRole('button', { name: 'Close' })).toBeVisible()
  const search = screen.getByRole('combobox', { name: 'Type to search' })
  await expect(search).toBeFocused()
  await expect(screen.getByRole('option').first()).toContainText(
    'Upload from device'
  )

  await search.fill('POLL')
  await expect(screen.getByRole('option')).toHaveCount(1)
  await expect(screen.getByTestId('composer-poll')).toContainText(
    'Polls • Ask a question with options'
  )
  await expect(
    screen.getByTestId('composer-poll').locator('mark').first()
  ).toBeVisible()

  await search.fill('zzz')
  await expect(screen.getByText('No actions found for "zzz"')).toBeVisible()

  await browser.keyboard.press('Escape')
  await expect(screen.getByRole('listbox')).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toBeFocused()
  await expect(screen.getByTestId('composer-input')).toHaveText(draft)

  // Keyboard only: open, filter, Enter runs the poll row, the draft stays
  await screen.getByTestId('composer-attach').click()
  await screen.getByRole('combobox', { name: 'Type to search' }).fill('poll')
  await browser.keyboard.press('Enter')
  await expect(screen.getByTestId('poll-question')).toBeVisible()
  await expect(
    screen.getByTestId('message').filter({ hasText: 'poll' })
  ).toHaveCount(0)
})
