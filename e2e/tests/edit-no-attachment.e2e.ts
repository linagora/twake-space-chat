// A message being edited takes no file (D737, completes D93): the attach
// menu keeps no file entry, and saving sends an edit, never a second message.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('editing a message offers no file entry and the save keeps one message (D737)', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const name = `Edit no file ${stamp}`
  const original = `typo ${stamp}`
  const fixed = `fixed ${stamp}`
  await createRoom(name, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await screen.getByTestId('composer-attach').click()
  await expect(screen.getByTestId('composer-computer')).toBeVisible()
  await fixtures.browser.keyboard.press('Escape')
  await screen.getByTestId('composer-input').fill(original)
  await screen.getByTestId('composer-send').click()
  const mine = screen.getByTestId('message').filter({ hasText: original })
  await expect(mine).toContainText(original)

  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-edit').click()
  await expect(screen.getByTestId('composer-context')).toBeVisible()
  // The « + » stays for the poll; no file entry in it
  await screen.getByTestId('composer-attach').click()
  await expect(screen.getByTestId('composer-poll')).toBeVisible()
  await expect(screen.getByTestId('composer-computer')).toHaveCount(0)
  await expect(screen.getByTestId('composer-drive')).toHaveCount(0)
  await fixtures.browser.keyboard.press('Escape')

  await screen.getByTestId('composer-input').fill(fixed)
  await screen.getByTestId('composer-send').click()
  const edited = screen.getByTestId('message').filter({ hasText: fixed })
  await expect(edited).toContainText('(edited)')
  await expect(edited).toHaveCount(1)
  await expect(
    screen.getByTestId('message').filter({ hasText: original })
  ).toHaveCount(0)
  // The edit ended: the computer entry is back
  await screen.getByTestId('composer-attach').click()
  await expect(screen.getByTestId('composer-computer')).toBeVisible()
  await fixtures.browser.keyboard.press('Escape')
})
