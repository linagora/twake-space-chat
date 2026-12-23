import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoomWithOldMessage } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the search of the room list finds a message this device never read, held by the server', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Server search ${stamp}`
  // Far behind the fillers, so that no sync brings it to the device
  await createRoomWithOldMessage(name, `quokka${stamp}`, 60)
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await screen.getByTestId('room-list-search').fill(`quokka${stamp}`)

  const found = screen.getByTestId('message-row').filter({ hasText: name })
  await expect(found).toBeVisible({ timeout: 30_000 })
  await expect(found).toContainText(`quokka${stamp}`)

  await found.click()
  await expect(
    screen.getByTestId('message').filter({ hasText: `quokka${stamp}` })
  ).toBeVisible({ timeout: 30_000 })
})
