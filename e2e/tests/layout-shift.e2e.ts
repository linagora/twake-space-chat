// Nothing already on screen moves when something arrives late (Emil audit,
// 2026-12-03, lot layout-shift): the error of a field is said in the line
// reserved under it, the buttons and fields below stay where they were.
// Written for the nightly run (D616), not run by hand.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the error of the id of a new contact does not push the buttons, and the field is not corrected', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('nav-contacts').click()
  await screen.getByTestId('contacts-add').click()

  const field = screen.getByTestId('new-contact-id')
  await expect(field).toHaveAttribute('autocapitalize', 'none')
  await expect(field).toHaveAttribute('autocorrect', 'off')
  await expect(field).toHaveAttribute('spellcheck', 'false')

  const before = await screen.getByTestId('new-contact-save').boundingBox()
  await field.fill('@@@')
  await expect(screen.getByText('Enter an ID like @name:server.')).toBeVisible()
  const after = await screen.getByTestId('new-contact-save').boundingBox()
  expect(after?.y).toBe(before?.y)
})

test('the error of a folder name already used does not push the chats below it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Twice ${String(Date.now())}`
  await signIn({ app, browser, screen })
  await app.open('/settings/folders')
  await screen.getByTestId('folder-new').click()
  await screen.getByTestId('folder-name').fill(name)
  await screen.getByTestId('folder-save').click()
  await expect(
    screen.getByTestId('folder-row').filter({ hasText: name })
  ).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('folder-new').click()
  const before = await screen.getByTestId('folder-search').boundingBox()
  await screen.getByTestId('folder-name').fill(name)
  await expect(
    screen.getByText('A folder with this name already exists.')
  ).toBeVisible()
  const after = await screen.getByTestId('folder-search').boundingBox()
  expect(after?.y).toBe(before?.y)
})
