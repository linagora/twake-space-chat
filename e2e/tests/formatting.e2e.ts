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
  await expect(input).toHaveText('**loud**')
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
  await expect(screen.getByTestId('composer-input')).toHaveText('**loud**')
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

test('the code button opens an empty chip, the caret in it, no backtick shown', async fixtures => {
  const { screen } = fixtures
  const name = `Empty chip ${String(Date.now())}`
  await createRoom(name, 'chip')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await screen.getByTestId('composer-formatting-toggle').click()
  await screen.getByTestId('format-code').click()
  const chip = input.getByRole('code')
  await expect(chip).toBeVisible()
  await expect(chip).toHaveText('')
  // The backticks are in the text but take no room
  const ticks = await fixtures.browser.evaluate(() =>
    [
      ...document.querySelectorAll('[data-testid="composer-input"] [data-tick]')
    ].map(tick => tick.getBoundingClientRect().width)
  )
  expect(ticks).toEqual([0, 0])
  await input.pressSequentially('ls -la')
  await expect(chip).toHaveText('ls -la')
  await expect(input).toHaveText('`ls -la`')
})

test('inline code shows as a chip in the field, without its backticks, as in Slack', async fixtures => {
  const { screen } = fixtures
  const name = `Inline code ${String(Date.now())}`
  const roomId = await createRoom(name, 'inline')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('run `npm test` then')
  // The Markdown stays the text; the chip is in the font of code, the
  // backticks take no room, what follows the closing one is out of the chip
  await expect(input).toHaveText('run `npm test` then')
  await expect(input.getByRole('code')).toHaveText('npm test')
  const styles = await fixtures.browser.evaluate(() => {
    const style = (selector: string): CSSStyleDeclaration =>
      getComputedStyle(
        document.querySelector(`[data-testid="composer-input"] ${selector}`) ??
          document.body
      )
    return [
      style('code').fontFamily,
      style('[data-tick]').fontSize,
      style('code').color
    ]
  })
  expect(styles[0]).toContain('monospace')
  expect(styles[1]).toBe('0px')
  await input.press('Enter')

  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).formatted_body)
    .toBe('run <code>npm test</code> then')
  // Sent, the code keeps the orange of the composer, as in Slack
  await expect(
    screen.getByTestId('message-bubble').getByRole('code')
  ).toHaveText('npm test')
  const sent = await fixtures.browser.evaluate(
    () =>
      getComputedStyle(
        document.querySelector('[data-testid="message-bubble"] code') ??
          document.body
      ).color
  )
  expect(sent).toBe(styles[2])
})

test('a chip does not make the line taller, and the code card has room around it', async fixtures => {
  const { screen } = fixtures
  const name = `Chip height ${String(Date.now())}`
  await createRoom(name, 'height')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await screen.getByTestId('composer-formatting-toggle').click()
  await input.pressSequentially('qwqdqwdwq')
  const height = async (): Promise<number> =>
    (await input.boundingBox())?.height ?? 0
  const plain = await height()
  await input.press('Shift+Home')
  await screen.getByTestId('format-code').click()
  await expect(input.getByRole('code')).toHaveText('qwqdqwdwq')
  expect(await height()).toBeLessThan(plain + 2)
  await screen.getByTestId('format-code').click()
  await expect(input.getByRole('code')).toHaveCount(0)
  expect(await height()).toBe(plain)

  // The card keeps 8 px from the edges of the field and 12 px before its text
  await screen.getByTestId('format-code_block').click()
  const code = screen.getByTestId('composer-code')
  await code.pressSequentially('dwwdw')
  const gaps = await fixtures.browser.evaluate(() => {
    const card = document.querySelector('[data-testid="composer-code-card"]')
    const area = card?.querySelector('textarea')
    const rect = card?.getBoundingClientRect()
    const text = area?.getBoundingClientRect()
    return [
      text && rect ? text.left - rect.left : 0,
      card ? Number.parseFloat(getComputedStyle(card).marginTop) : 0
    ]
  })
  expect(gaps[0]).toBeGreaterThanOrEqual(16)
  expect(gaps[1]).toBe(8)
})
