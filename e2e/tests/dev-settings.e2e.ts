import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

for (const width of [390, 1280]) {
  test(`the Development section shows after 10 clicks on the version line at ${String(width)} px, and its switch lasts across a reload`, async ({
    app,
    browser,
    screen
  }) => {
    await browser.setViewport({ width, height: 800 })
    try {
      await signIn({ app, browser, screen })
      await expect(screen.getByTestId('room-list')).toBeVisible({
        timeout: 30_000
      })

      await screen.getByTestId('open-settings').click()
      await screen.getByTestId('open-about').click()
      await expect(screen.getByTestId('app-version')).toBeVisible()
      await expect(screen.getByTestId('open-development')).toHaveCount(0)

      for (let i = 0; i < 10; i += 1) {
        await screen.getByTestId('app-version').click()
      }
      await expect(screen.getByTestId('app-version')).toBeVisible()
      if (width < 769) await screen.getByTestId('back-to-list').click()
      await screen.getByTestId('open-development').click()

      const toggle = screen.getByTestId('toggle-dev-meet-iframe')
      await expect(toggle).not.toBeChecked()
      await toggle.click()
      await expect(toggle).toBeChecked()

      await browser.reload()
      await expect(screen.getByTestId('toggle-dev-meet-iframe')).toBeChecked({
        timeout: 30_000
      })
    } finally {
      await browser.evaluate(() => {
        localStorage.removeItem('twake-chat.dev.revealed')
        localStorage.removeItem('twake-chat.dev.meetIframe')
      })
    }
  })
}
