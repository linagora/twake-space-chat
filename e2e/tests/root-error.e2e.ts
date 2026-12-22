import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a render error shows « Recharger », which brings the app back', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Crash ${stamp}`
  const roomId = await createRoom(name, `Hello ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('timeline')).toContainText(`Hello ${stamp}`)

  await browser.evaluate(() => {
    Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', {
      configurable: true,
      get() {
        throw new Error('render failure')
      }
    })
  })
  await bobSays(roomId, `Boom ${stamp}`)

  const reload = screen.getByTestId('crash-reload')
  await expect(reload).toBeVisible({ timeout: 30_000 })

  await reload.click()
  await expect(screen.getByTestId('timeline')).toContainText(`Boom ${stamp}`, {
    timeout: 30_000
  })
})
