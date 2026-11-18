// A screen that throws while rendering shows a way out instead of a white
// page: « Recharger » reloads it (D40, decision of 2026-11-18). The error
// still goes to Sentry through the handlers of createRoot.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a render error shows « Recharger », which brings the app back', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Crash ${stamp}`
  const roomId = await createRoom(name, `Hello ${stamp}`)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await expect(screen.getByTestId('timeline')).toContainText(`Hello ${stamp}`)

  // The time of the next message cannot be formatted: its bubble throws
  await browser.evaluate(() => {
    Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', {
      configurable: true,
      get() {
        throw new Error('render failure')
      }
    })
  })
  await bobSays(roomId, `Boom ${stamp}`)

  const reload = screen.getByRole('button', { name: 'Recharger' })
  await expect(reload).toBeVisible({ timeout: 30_000 })

  // A page loaded again has its own Intl: the app is back, on its room
  await reload.click()
  await expect(screen.getByTestId('timeline')).toContainText(`Boom ${stamp}`, {
    timeout: 30_000
  })
})
