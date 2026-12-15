// The draft of a conversation is the same in every open tab (#930, D512):
// passed between the tabs, never written to localStorage (D16).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

declare global {
  interface Window {
    draftTab?: Window | null
  }
}

test('a draft shows in another tab, and a send clears it there', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const roomId = await createRoom(`Draft tabs ${stamp}`, 'Hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Draft tabs ${stamp}`)

  // The second tab opens first: window.open copies the sessionStorage of its
  // opener, so a draft typed before would show there without any sync
  await browser.evaluate(id => {
    window.draftTab = window.open(`/rooms/${id}`, '_blank')
  }, roomId)
  const secondTabDraft = (): Promise<string | null> =>
    browser.evaluate(
      () =>
        window.draftTab?.document.querySelector(
          '[data-testid="composer-input"]'
        )?.textContent ?? null
    )
  await expect.poll(secondTabDraft, { timeout: 30_000 }).toBe('')

  // Typed in the first tab: the open second tab follows
  const input = screen.getByTestId('composer-input')
  await input.fill(`Started here ${stamp}`)
  await expect
    .poll(secondTabDraft, { timeout: 30_000 })
    .toBe(`Started here ${stamp}`)
  expect(
    await browser.evaluate(() =>
      Object.keys(localStorage).some(key => key.includes('draft'))
    )
  ).toBe(false)

  // Sent from the first tab: gone from the second
  await input.press('Enter')
  await expect.poll(secondTabDraft, { timeout: 30_000 }).toBe('')
  await browser.evaluate(() => {
    window.draftTab?.close()
  })
})
