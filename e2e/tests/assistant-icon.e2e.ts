import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom, registerStranger } from './rooms'
import { answerAsAssistant } from './sideService'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the assistant icon of the room header is drawn by lottie and stays after a hover', async ({
  app,
  browser,
  screen
}) => {
  const { strangerId } = await registerStranger('bot_icon')
  await answerAsAssistant(
    { browser },
    { userId: strangerId, deviceId: 'ASSISTANT', masterKey: 'none' }
  )
  const room = await createRoom(
    `Assistant icon ${String(Date.now())}`,
    'hi',
    [],
    {
      encrypted: true
    }
  )
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  const animation = browser.waitForResponse(/\/lottie\/anim-scribe\.json$/, {
    timeout: 60_000
  })
  await app.open(`/rooms/${encodeURIComponent(room)}`)
  const button = screen.getByTestId('header-invite-assistant')
  await expect(button).toBeVisible({ timeout: 30_000 })
  expect((await animation).ok).toBe(true)

  const drawn = (): Promise<boolean> =>
    browser.evaluate(
      () =>
        document
          .querySelector(
            '[data-testid="header-invite-assistant"] [data-testid="assistant-icon"]'
          )
          ?.querySelector('svg') != null
    )
  await expect.poll(drawn, { timeout: 30_000 }).toBe(true)

  await button.hover()
  await expect(screen.getByTestId('assistant-icon').first()).toBeVisible()
  expect(await drawn()).toBe(true)
})
