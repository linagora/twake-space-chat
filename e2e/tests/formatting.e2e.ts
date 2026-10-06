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

  // Nothing selected: the marks go around the caret
  await input.click()
  await screen.getByTestId('format-bold').click()
  await input.pressSequentially('loud')
  await expect(input).toHaveValue('**loud**')
  await input.press('End')
  await input.press('Shift+Enter')
  await screen.getByTestId('format-code_block').click()
  await input.pressSequentially('def f():')
  await input.press('Enter')
  await input.pressSequentially('    return 1')
  await expect(input).toHaveValue('**loud**\n```\ndef f():\n    return 1\n```')
  await screen.getByTestId('composer-send').click()

  const message = screen.getByTestId('message').filter({ hasText: 'loud' })
  await expect(message).toContainText('def f():')
  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).formatted_body)
    .toBe('<strong>loud</strong><pre><code>def f():\n    return 1</code></pre>')
})
