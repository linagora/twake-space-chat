import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom, registerStranger } from './rooms'
import { answerAsAssistant } from './sideService'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// The assistant icon is the animated one (Lottie) wherever the app shows it:
// here the « AI assistant » action of the header of a room.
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
  // An encrypted room of its owner offers the assistant (as assistant.e2e.ts)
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

  // Lottie replaces the still icon by its own drawing, inside the box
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

  // The pointer on the button replays it; the icon stays in place
  await button.hover()
  await expect(screen.getByTestId('assistant-icon').first()).toBeVisible()
  expect(await drawn()).toBe(true)
})
