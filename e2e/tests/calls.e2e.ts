import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { bobJoinsTheCall } from './callBob'
import { signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test(
  'two people hold a call: each sees the other, and Bob is heard',
  { timeout: 300_000 },
  async fixtures => {
    const { app, browser, screen } = fixtures
    const stamp = String(Date.now())
    const roomId = await createRoom(`Call ${stamp}`, 'Call me when you can')
    const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
    try {
      await signIn(fixtures)
      await expect(screen.getByTestId('room-list')).toBeVisible({
        timeout: 120_000
      })
      // Bob started the call of a group: everyone of the room is rung
      // (MSC4075), Alice too, wherever she is in the app
      await expect(screen.getByTestId('incoming-call')).toBeVisible({
        timeout: 30_000
      })
      // A dialog in the middle of the screen: who calls, answer or decline
      await expect(screen.getByTestId('incoming-call')).toContainText(
        `Call ${stamp}`
      )
      await expect(screen.getByTestId('answer-call')).toBeVisible()
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)

      // The call goes on: the button says how many are in it
      const start = screen.getByTestId('start-call')
      await expect(start).toHaveAttribute('aria-label', /Join the call \(1 /, {
        timeout: 30_000
      })
      await start.click()
      // This browser has no microphone: Alice listens, without one
      await screen.getByTestId('call-microphone-switch').click()
      await screen.getByTestId('join-call').click()

      await expect(screen.getByTestId('call-tile')).toHaveCount(2, {
        timeout: 30_000
      })
      // Bob's camera shows in his tile
      await expect
        .poll(
          () =>
            browser.evaluate(() =>
              [...document.querySelectorAll('[data-testid="call-tile"]')].some(
                tile =>
                  tile.textContent?.includes('bob') === true &&
                  tile.querySelector('video') !== null
              )
            ),
          { timeout: 30_000 }
        )
        .toBe(true)
      // Bob's voice plays: a hidden audio element with data flowing
      await expect
        .poll(
          () =>
            browser.evaluate(() =>
              [...document.querySelectorAll('audio')].some(
                element => !element.paused && element.readyState >= 2
              )
            ),
          { timeout: 30_000 }
        )
        .toBe(true)
      // And Bob sees Alice arrive
      await expect.poll(() => bob.tiles(), { timeout: 30_000 }).toBe(2)

      // The call screen itself passes axe, in the middle of the call
      await expectNoAxeViolations(browser)

      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    } finally {
      bob.stop()
    }
  }
)
