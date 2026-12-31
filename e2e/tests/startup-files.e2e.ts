import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { seeNoAutoSignIn, signIn } from './flows'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the files of a session are asked for once, by the page that starts it and never by the sign-in page', async ({
  app,
  browser,
  screen
}) => {
  await seeNoAutoSignIn({ browser })
  await app.open('/')
  await expect(screen.getByTestId('sign-in')).toBeVisible({ timeout: 30_000 })
  expect(await wasmAsked(browser)).toBe(0)

  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect.poll(() => wasmAsked(browser)).toBe(1)

  await app.open('/')
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  expect(await wasmAsked(browser)).toBe(0)
})

function wasmAsked(browser: {
  evaluate: <T>(fn: () => T) => Promise<T>
}): Promise<number> {
  return browser.evaluate(
    () =>
      performance
        .getEntriesByType('resource')
        .filter(entry => entry.name.endsWith('.wasm')).length
  )
}
