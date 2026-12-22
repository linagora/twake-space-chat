import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('undo takes a pasted link back out of the message field, redo puts it back', async ({
  app,
  browser,
  screen
}) => {
  const name = `Undo paste ${String(Date.now())}`
  await createRoom(name, 'hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('bonjour')
  await browser.evaluate(() => {
    const field = document.querySelector<HTMLElement>(
      '[data-testid="composer-input"]'
    )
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
  await expect(input).toContainText('https://example.org/docs')

  await input.press('ControlOrMeta+z')
  await expect(input).toHaveText('bonjour')
  await input.press('ControlOrMeta+Shift+z')
  await expect(input).toContainText('https://example.org/docs')
})

test('after a send, undo does not bring the sent message back', async ({
  app,
  browser,
  screen
}) => {
  const name = `Undo send ${String(Date.now())}`
  await createRoom(name, 'hello')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('bonjour')
  await screen.getByTestId('composer-send').click()
  await expect(
    screen.getByTestId('message').filter({ hasText: 'bonjour' })
  ).toBeVisible()
  await expect(input).toHaveText('')

  await input.click()
  await input.press('ControlOrMeta+z')
  await expect(input).toHaveText('')
})
