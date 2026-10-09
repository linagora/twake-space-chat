import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { aliceDirectRoomWithStranger } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the first opening of the assistant shows what it does, and sends a first request', async fixtures => {
  const { screen, browser } = fixtures
  // A new user plays the assistant of alice: its conversation is new, empty
  const { roomId, strangerId } = await aliceDirectRoomWithStranger()
  await browser.route('http://127.0.0.1:3001/_twake/v1/bots/me', route =>
    route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST'
      },
      json: { userId: strangerId, deviceId: 'ASSISTANT', masterKey: 'none' }
    })
  )
  await signIn(fixtures)
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })
  await fixtures.app.open(`/rooms/${encodeURIComponent(roomId)}`)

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
  await expect(card).toHaveCount(0)
})
