import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { aliceDirectRoomWithStranger } from './rooms'
import { answerAsAssistant } from './sideService'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the assistant shows what it does, sends a first request, and keeps its card above the messages', async ({
  app,
  browser,
  screen
}) => {
  // A new user plays the assistant of alice: its conversation is new, empty
  const { roomId, strangerId } = await aliceDirectRoomWithStranger()
  await answerAsAssistant(
    { browser },
    {
      userId: strangerId,
      deviceId: 'ASSISTANT',
      masterKey: 'none'
    }
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)

  const card = screen.getByTestId('empty-conversation')
  await expect(card).toContainText('Your assistant is ready', {
    timeout: 30_000
  })
  await expect(card).toContainText('asks for your agreement')
  const prompts = screen.getByRole('group', { name: 'First requests' })
  await expect(prompts.getByRole('button')).toHaveCount(5)
  await expectNoAxeViolations(browser)

  // A press sends the request as the user would type it
  await prompts.getByRole('button', { name: 'What it can access' }).click()
  await expect(screen.getByTestId('timeline')).toContainText(
    'What can you access?',
    { timeout: 30_000 }
  )
  // The card stays at the top, the message under it
  await expect(card).toBeVisible()
  await expect(prompts.getByRole('button')).toHaveCount(5)
  await expectNoAxeViolations(browser)
})
