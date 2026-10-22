import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user formats a message from the toolbar and sends a code block', async fixtures => {
  const { screen } = fixtures
  const name = `Formatting ${String(Date.now())}`
  const roomId = await createRoom(name, 'show me the code')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const input = screen.getByTestId('composer-input')
  // Opening a room puts the caret in its message field, as in Slack
  await expect(input).toBeFocused()

  // The formats wait folded behind the tab over the field
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()
  await screen.getByTestId('composer-formatting-toggle').click()
  // The main formats on one line, code block beside code as in Slack; the
  // arrow unfolds the others
  await expect(screen.getByTestId('format-code_block')).toBeVisible()
  await expect(screen.getByTestId('format-quote')).toBeHidden()
  await screen.getByTestId('composer-formatting-more').click()
  // Nothing selected: the marks go around the caret
  await input.click()
  await screen.getByTestId('format-bold').click()
  await input.pressSequentially('loud')
  await expect(input).toHaveValue('**loud**')
  // Past the closing marks (End does nothing in the browser of the suite)
  await input.press('ArrowRight')
  await input.press('ArrowRight')
  // The code block is a card of its own, in the font of code, as in Slack
  await screen.getByTestId('format-code_block').click()
  const code = screen.getByTestId('composer-code')
  await expect(code).toBeFocused()
  // No blank line under the card while it is written in
  await expect(screen.getByTestId('composer-text')).toBeHidden()
  await code.pressSequentially('def f():')
  await code.press('Enter')
  await code.pressSequentially('    return 1')
  await expect(code).toHaveValue('def f():\n    return 1')
  await expect(screen.getByTestId('composer-input')).toHaveValue('**loud**')
  await screen.getByTestId('composer-send').click()

  const message = screen.getByTestId('message').filter({ hasText: 'loud' })
  await expect(message).toContainText('def f():')
  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).formatted_body)
    .toBe('<strong>loud</strong><pre><code>def f():\n    return 1</code></pre>')
})

test('« ```code » then Enter opens a code card holding the code', async fixtures => {
  const { screen } = fixtures
  const name = `Fence ${String(Date.now())}`
  await createRoom(name, 'fence')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await screen.getByTestId('composer-formatting-toggle').click()
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('```const a = 1;')
  await input.press('Enter')
  await expect(screen.getByTestId('composer-code')).toHaveValue('const a = 1;')
})
