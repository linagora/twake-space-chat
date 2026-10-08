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

test('the Link button asks for the text and the address, and edits a link', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Link dialog ${String(Date.now())}`
  await createRoom(name, 'hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('read the docs')
  await browser.evaluate(() => {
    document
      .querySelector<HTMLTextAreaElement>('[data-testid="composer-input"]')
      ?.setSelectionRange(9, 13)
    return true
  })
  await screen.getByTestId('composer-formatting-toggle').click()
  await screen.getByTestId('format-link').click()
  // The selection is the text; a wrong address keeps « Add » disabled
  await expect(screen.getByTestId('link-text')).toHaveValue('docs')
  await screen.getByTestId('link-url').fill('not a link')
  await expect(screen.getByTestId('link-confirm')).toBeDisabled()
  // Escape gives the focus back to the composer
  await browser.keyboard.press('Escape')
  await expect(input).toBeFocused()
  await expect(input).toHaveValue('read the docs')

  await screen.getByTestId('format-link').click()
  await screen.getByTestId('link-url').fill('www.example.org/docs')
  await screen.getByTestId('link-confirm').click()
  await expect(input).toHaveValue(
    'read the [docs](https://www.example.org/docs)'
  )
  await expect(input).toBeFocused()

  // The caret in the link: the dialog opens with its values and replaces it
  await browser.evaluate(() => {
    document
      .querySelector<HTMLTextAreaElement>('[data-testid="composer-input"]')
      ?.setSelectionRange(12, 12)
    return true
  })
  await screen.getByTestId('format-link').click()
  await expect(screen.getByTestId('link-text')).toHaveValue('docs')
  await expect(screen.getByTestId('link-url')).toHaveValue(
    'https://www.example.org/docs'
  )
  await screen.getByTestId('link-text').fill('the docs')
  await screen.getByTestId('link-confirm').click()
  await expect(input).toHaveValue(
    'read the [the docs](https://www.example.org/docs)'
  )

  await screen.getByTestId('composer-send').click()
  await expect(screen.getByRole('link', { name: 'the docs' })).toHaveAttribute(
    'href',
    'https://www.example.org/docs'
  )
})
