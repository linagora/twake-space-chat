import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('My notes (you) opens the same room each time, with the message sent, at the top of the list', async ({
  app,
  browser,
  screen
}) => {
  const note = `Note to self ${String(Date.now())}`
  await signIn({ app, browser, screen })

  await screen.getByTestId('create-room').click()
  await expect(screen.getByTestId('create-my-notes')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('create-my-notes').click()
  await expect(screen.getByTestId('timeline').first()).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('composer-input').first().fill(note)
  await screen.getByTestId('composer-send').first().click()
  await expect(
    screen.getByTestId('timeline').first().getByText(note)
  ).toBeVisible({
    timeout: 30_000
  })

  await browser.reload()
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await screen.getByTestId('create-room').click()
  await screen.getByTestId('create-my-notes').click()
  await expect(
    screen.getByTestId('timeline').first().getByText(note)
  ).toBeVisible({
    timeout: 30_000
  })

  await expect(screen.getByTestId('room-row').first()).toContainText('My notes')
})
