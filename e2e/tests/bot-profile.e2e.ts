import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoomWithStranger } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a bot known by its id shows « Bot » beside its messages, and its profile offers no call and no message', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Bot profile ${stamp}`
  const { strangerId } = await createRoomWithStranger(
    name,
    `Bonjour ${stamp}`,
    '-bot'
  )
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const message = screen
    .getByTestId('message')
    .filter({ hasText: `Bonjour ${stamp}` })
  await expect(message.getByTestId('bot-badge').first()).toHaveText('Bot', {
    timeout: 30_000
  })

  await message.getByTestId('message-author').first().click()
  const panel = screen.getByTestId('profile-panel')
  await expect(panel).toContainText(strangerId)
  await expect(panel.getByTestId('bot-badge').first()).toHaveText('Bot')
  await expect(panel.getByTestId('profile-bot-note')).toHaveText(
    'Automated account: no calls or direct messages'
  )
  await expect(panel.getByTestId('profile-search')).toBeVisible()
  await expect(panel.getByTestId('profile-video')).toHaveCount(0)
  await expect(panel.getByTestId('profile-message')).toHaveCount(0)
  await expectNoAxeViolations(browser)
})
