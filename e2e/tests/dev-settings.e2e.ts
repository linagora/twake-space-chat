import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// The reveal is a click on the version line of the About page: on a phone the
// list is hidden once a page is open, so 10 clicks on the list entry would
// need 10 returns. 390 px wide (phone) and 1280 px (desktop).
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
      // Hidden until revealed: not even the list of a wide screen shows it
      await expect(screen.getByTestId('open-development')).toHaveCount(0)

      // Ten clicks without leaving the page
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
      // The next test starts with the section hidden and the switch off again
      await browser.evaluate(() => {
        localStorage.removeItem('twake-chat.dev.revealed')
        localStorage.removeItem('twake-chat.dev.meetIframe')
      })
    }
  })
}
