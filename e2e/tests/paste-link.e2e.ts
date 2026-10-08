import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('pasting an address over a selection makes it a link', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Paste link ${String(Date.now())}`
  await createRoom(name, 'hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('read the docs')
  // Select « docs » (the last four characters), then paste an address
  await browser.evaluate(() => {
    const field = document.querySelector<HTMLTextAreaElement>(
      '[data-testid="composer-input"]'
    )
    field?.setSelectionRange(9, 13)
    const data = new DataTransfer()
    data.setData('text/plain', 'https://example.org/docs')
    field?.dispatchEvent(
      new ClipboardEvent('paste', {
        clipboardData: data,
        bubbles: true,
        cancelable: true
      })
    )
    return true
  })
  await expect(input).toHaveValue('read the [docs](https://example.org/docs)')
})
