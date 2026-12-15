import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { unfoldFormats } from './composerTools'
import { type Fixtures, openRoom, signIn } from './flows'
import { aliceSaysFormatted, bobReadsLastContent, createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a message with a table shows a table, which scrolls inside its bubble on a phone', async ({
  app,
  browser,
  screen
}) => {
  const name = `Table ${String(Date.now())}`
  const roomId = await createRoom(name, 'a table is coming')
  // Eight columns of one word with nothing to break at: wider than a phone
  const columns = Array.from({ length: 8 }, (_, i) => `Column${String(i)}`)
  const cells = columns.map((_, i) => `unbreakablevalue${String(i)}`)
  await aliceSaysFormatted(
    roomId,
    `${columns.join(' ')}\n${cells.join(' ')}`,
    `<table><thead><tr>${columns.map(text => `<th>${text}</th>`).join('')}</tr></thead><tbody><tr>${cells.map(text => `<td>${text}</td>`).join('')}</tr></tbody></table>`
  )
  await browser.setViewport({ width: 390, height: 844 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByRole('table')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByRole('columnheader')).toHaveCount(8)
  await expect(screen.getByRole('cell')).toHaveCount(8)
  await expect(
    screen.getByRole('columnheader', { name: 'Column7' })
  ).toHaveText('Column7')
  await expect(
    screen.getByRole('cell', { name: 'unbreakablevalue7' })
  ).toHaveText('unbreakablevalue7')

  const layout = await browser.evaluate(() => {
    const table = document.querySelector(
      '[data-testid="message-bubble"] table'
    )!
    const bubble = table.closest('[data-testid="message-bubble"]')!
    const scrollsAcross = (element: Element): boolean =>
      ['auto', 'scroll'].includes(getComputedStyle(element).overflowX) &&
      element.scrollWidth > element.clientWidth + 1
    const chain: Element[] = []
    for (
      let element: Element | null = table;
      element;
      element = element.parentElement
    )
      chain.push(element)
    const scroller = chain.find(scrollsAcross)
    // The end of the table is reached by scrolling
    if (scroller) scroller.scrollLeft = scroller.scrollWidth
    const around = bubble.getBoundingClientRect()
    const last = [...table.querySelectorAll('td')].at(-1)!
    return {
      scrollsInBubble: scroller !== undefined && bubble.contains(scroller),
      lastCellReached: last.getBoundingClientRect().right <= around.right + 1,
      bubbleOnScreen: around.left >= 0 && around.right <= window.innerWidth,
      // Nothing around the bubble scrolls sideways: list, pane, page
      outsideScrolls: chain
        .filter(element => element !== bubble && element.contains(bubble))
        .some(scrollsAcross),
      pageFits: document.documentElement.scrollWidth <= window.innerWidth
    }
  })
  expect(layout).toEqual({
    scrollsInBubble: true,
    lastCellReached: true,
    bubbleOnScreen: true,
    outsideScrolls: false,
    pageFits: true
  })
})

test('a user formats a message from the toolbar and sends a code block', async ({
  app,
  browser,
  screen
}) => {
  const name = `Formatting ${String(Date.now())}`
  const roomId = await createRoom(name, 'show me the code')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  // Opening a room puts the caret in its message field, as in Slack
  await expect(input).toBeFocused()

  // Folded: no bar over the text, « Aa » in the row under it
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()
  await expect(screen.getByTestId('composer-formatting-toggle')).toBeVisible()
  // « Aa » unfolds every format at once, in that row, without the lists
  await unfoldFormats(screen)
  await expect(screen.getByTestId('format-code_block')).toBeVisible()
  await expect(screen.getByTestId('format-quote')).toBeVisible()
  await expect(screen.getByTestId('format-bullet_list')).toHaveCount(0)
  await expect(screen.getByTestId('format-ordered_list')).toHaveCount(0)
  await expect(screen.getByTestId('composer-formatting-more')).toHaveCount(0)
  // A second click folds them again, and the composer keeps its height
  const height = (await screen.getByTestId('composer-field').boundingBox())!
    .height
  await screen.getByTestId('composer-formatting-toggle').click()
  await expect(screen.getByTestId('composer-formatting')).toBeHidden()
  expect(
    (await screen.getByTestId('composer-field').boundingBox())!.height
  ).toBe(height)
  await unfoldFormats(screen)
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

test('a code block opens in a windowed full screen, from a button on its hover', async ({
  app,
  browser,
  screen
}) => {
  const name = `Code expand ${String(Date.now())}`
  await createRoom(name, 'expand the code')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await unfoldFormats(screen)
  await screen.getByTestId('format-code_block').click()
  const code = screen.getByTestId('composer-code')
  await code.pressSequentially('def f():')
  await code.press('Enter')
  await code.pressSequentially('    return 1')
  await screen.getByTestId('composer-send').click()

  const message = screen.getByTestId('message').filter({ hasText: 'def f():' })
  // No button until the pointer is over the code block
  await expect(screen.getByTestId('code-expand')).toHaveCount(0)
  await message.locator('pre').hover()
  await screen.getByTestId('code-expand').click()
  const dialog = screen.getByTestId('code-expand-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.locator('pre')).toHaveText('def f():\n    return 1')
  await screen.getByTestId('code-expand-close').click()
  await expect(screen.getByTestId('code-expand-dialog')).toHaveCount(0)
})

// Clément, 2026-11-20: in the window of the code, a long line wraps, Copy
// copies the code and Ctrl+A / Cmd+A selects the code alone, not the page
test('the window of a code block wraps a long line, copies it and selects it alone', async ({
  app,
  browser,
  screen
}) => {
  const name = `Code wrap ${String(Date.now())}`
  await createRoom(name, 'a long line')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  // One unbroken token, no space nor hyphen to break at: wider than any screen
  const line = `total=${'abcdefgh'.repeat(40)}`
  await screen.getByTestId('composer-input').click()
  await unfoldFormats(screen)
  await screen.getByTestId('format-code_block').click()
  await screen.getByTestId('composer-code').pressSequentially(line)
  await screen.getByTestId('composer-send').click()

  // One selector: the runner has no chained locator
  await browser
    .locator('[data-testid="message"]:has-text("total=") pre')
    .hover()
  await screen.getByTestId('code-expand').click()
  await expect(screen.getByTestId('code-expand-dialog')).toBeVisible()
  const pre = '[data-testid="code-expand-dialog"] pre'
  await expect(browser.locator(pre)).toHaveText(line)
  // Wrapped: nothing to scroll sideways
  expect(
    await browser.evaluate(selector => {
      const code = document.querySelector(selector)
      return code !== null && code.scrollWidth <= code.clientWidth
    }, pre)
  ).toBe(true)

  // The clipboard of the browser of the suite may refuse a write: the page
  // records it instead, to check the text that went
  await browser.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) => {
          ;(window as unknown as { copiedCode: string }).copiedCode = text
          return Promise.resolve()
        }
      }
    })
  })
  const copy = screen.getByTestId('code-expand-copy')
  await expect(copy).toHaveAccessibleName('Copy the code')
  await copy.click()
  await expect(copy).toHaveAccessibleName('Code copied')
  expect(
    await browser.evaluate(
      () => (window as unknown as { copiedCode?: string }).copiedCode
    )
  ).toBe(line)
  // Back to « Copy the code » after a moment
  await expect(copy).toHaveAccessibleName('Copy the code', { timeout: 5_000 })

  // The focus is in the window (on Copy): Ctrl+A, then Cmd+A, select the code
  const selection = (): Promise<string> =>
    browser.evaluate(() => {
      const selected = window.getSelection()
      const code = document.querySelector(
        '[data-testid="code-expand-dialog"] pre'
      )
      // The code of the window, not the same text in the message behind it
      return code?.contains(selected?.anchorNode ?? null)
        ? (selected?.toString() ?? '')
        : 'outside the window'
    })
  for (const keys of ['Control+a', 'Meta+a']) {
    await browser.evaluate(() => {
      window.getSelection()?.removeAllRanges()
    })
    await browser.keyboard.press(keys)
    await expect.poll(selection).toBe(line)
  }
})

// Clément, 2026-11-08 (reverses the opening of 2026-11-06): « ```code »
// stays text, the card appears when the closing « ``` » is typed
test('typing « ```code``` » makes a code card at the closing fence, sent as a code block', async ({
  app,
  browser,
  screen
}) => {
  const name = `Fence typed ${String(Date.now())}`
  const roomId = await createRoom(name, 'fence typed')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('```code')
  // Still open: text as typed, no card
  await expect(input).toHaveText('```code')
  await expect(screen.getByTestId('composer-code-card')).toHaveCount(0)
  // The closing « ``` » makes the card, the caret in the text after it
  await input.pressSequentially('```')
  const code = screen.getByTestId('composer-code')
  await expect(code).toHaveValue('code')
  await expect(screen.getByTestId('composer-text')).toBeFocused()
  await expect(input).toHaveText('')
  await screen.getByTestId('composer-send').click()

  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).formatted_body)
    .toBe('<pre><code>code</code></pre>')
})

// Clément, 2026-11-07: « see ```test``` » typed must give the text, then a
// card holding « test », never inline chips, a card under the raw text or a
// stray backtick. He types on US International, where the backtick is a dead
// key: the runner has no composition (no CDP, `browser.keyboard` is press and
// type only), so the dead keys are covered by Composer.spec.tsx alone; here
// the plain keys, typed in one go through the keyboard of the page.
// « see ```test``` » then « after », typed in one go: the keys go where the
// caret is, as a person goes on typing
const typeSeeTestAfter = async (fixtures: Fixtures): Promise<string> => {
  const { screen, browser } = fixtures
  const name = `Fence after text ${String(Date.now())}`
  const roomId = await createRoom(name, 'fence after text')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('see ```test')
  await expect(input).toHaveText('see ```test')
  await expect(screen.getByTestId('composer-code-card')).toHaveCount(0)
  await browser.keyboard.type('```')
  const code = screen.getByTestId('composer-code')
  await expect(code).toHaveValue('test')
  const after = screen.getByTestId('composer-text')
  await expect(after).toBeFocused()
  await browser.keyboard.type('after')
  await expect(screen.getByTestId('composer-code-card')).toHaveCount(1)
  await expect(input).toHaveText(/^see\s*$/)
  await expect(after).toHaveText('after')
  return roomId
}

test('typing « see ```test``` » keeps the text, makes a card of « test », and the text after it', async ({
  app,
  browser,
  screen
}) => {
  const roomId = await typeSeeTestAfter({ app, browser, screen })
  await screen.getByTestId('composer-send').click()

  // The space typed before the fence is no part of the need
  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).formatted_body)
    .toMatch(/^see\s*<pre><code>test<\/code><\/pre>after$/)
})

// What Clément sees, judged on the pixels on top of the checks above: a
// backtick drawn at a size of zero (D332) is in the text, not on screen
test(
  'typing « see ```test``` » looks like text, a code card, then text, judged by an agent',
  // The agent needs an OpenRouter key (e2e/.env, or a CI secret)
  {
    skip: process.env.OPENROUTER_API_KEY
      ? false
      : 'OPENROUTER_API_KEY is not set'
  },
  async ({ agent, app, browser, screen }) => {
    await typeSeeTestAfter({ app, browser, screen })
    await agent.assert(
      'In the message composer at the bottom, the word "see" is plain text; under it is a grey code card in a monospace font that holds exactly the word "test" and nothing else; under the card the word "after" is plain text. No backtick character (`) is visible anywhere in the composer, and no word is drawn as a small inline code chip.',
      { vision: true }
    )

    await screen.getByTestId('composer-send').click()
    const message = screen.getByTestId('message').filter({ hasText: 'after' })
    await expect(message).toContainText('test')
    await agent.assert(
      'The last message of the conversation shows the word "see" as plain text, then a code block in a monospace font holding exactly the word "test", then the word "after" as plain text. No backtick character (`) is visible in that message.',
      { vision: true }
    )
  }
)

test('the code button opens an empty chip, the caret in it, no backtick shown', async ({
  app,
  browser,
  screen
}) => {
  const name = `Empty chip ${String(Date.now())}`
  await createRoom(name, 'chip')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await unfoldFormats(screen)
  await screen.getByTestId('format-code').click()
  const chip = input.getByRole('code')
  await expect(chip).toBeVisible()
  await expect(chip).toHaveText('')
  // The backticks are in the text but take no room
  const ticks = await browser.evaluate(() =>
    [
      ...document.querySelectorAll('[data-testid="composer-input"] [data-tick]')
    ].map(tick => tick.getBoundingClientRect().width)
  )
  expect(ticks).toEqual([0, 0])
  await input.pressSequentially('ls -la')
  await expect(chip).toHaveText('ls -la')
  await expect(input).toHaveText('`ls -la`')
})

test('inline code shows as a chip in the field, without its backticks, as in Slack', async ({
  app,
  browser,
  screen
}) => {
  const name = `Inline code ${String(Date.now())}`
  const roomId = await createRoom(name, 'inline')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('run `npm test` then')
  // The Markdown stays the text; the chip is in the font of code, the
  // backticks take no room, what follows the closing one is out of the chip
  await expect(input).toHaveText('run `npm test` then')
  await expect(input.getByRole('code')).toHaveText('npm test')
  const styles = await browser.evaluate(() => {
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
  const sent = await browser.evaluate(
    () =>
      getComputedStyle(
        document.querySelector('[data-testid="message-bubble"] code') ??
          document.body
      ).color
  )
  expect(sent).toBe(styles[2])
})

test('a chip does not make the line taller, and the code card has room around it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Chip height ${String(Date.now())}`
  await createRoom(name, 'height')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  await input.pressSequentially('qwqdqwdwq')
  const height = async (): Promise<number> =>
    (await input.boundingBox())?.height ?? 0
  const plain = await height()
  await input.press('Shift+Home')
  await unfoldFormats(screen)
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
  const gaps = await browser.evaluate(() => {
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

// A colleague typed a list with indented sub-items in Chat: the indentation
// was lost and they sent it from Element. The nested list now shows in the
// message and goes out as nested ul / li.
test('typing a list with indented sub-items sends a nested list', async ({
  app,
  browser,
  screen
}) => {
  const name = `Nested list ${String(Date.now())}`
  const roomId = await createRoom(name, 'nested lists')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  await input.click()
  const lines = [
    '- *Question one*',
    '  - answer one',
    '- *Question two*',
    '  - answer two'
  ]
  for (const [index, line] of lines.entries()) {
    if (index > 0) await browser.keyboard.press('Shift+Enter')
    await browser.keyboard.type(line)
  }
  await screen.getByTestId('composer-send').click()

  const message = screen
    .getByTestId('message')
    .filter({ hasText: 'answer two' })
  await expect(message).toBeVisible({ timeout: 30_000 })
  // Two items in the outer list, each holding a list of its own answer
  await expect(message.getByRole('list')).toHaveCount(3)
  await expect(message.getByRole('listitem')).toHaveCount(4)
  const outer = message.getByRole('list').first()
  await expect(outer.getByRole('list')).toHaveCount(2)
  await expect(outer.getByRole('listitem').first()).toContainText('answer one')
  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).formatted_body)
    .toBe(
      '<ul><li><em>Question one</em><ul><li>answer one</li></ul></li>' +
        '<li><em>Question two</em><ul><li>answer two</li></ul></li></ul>'
    )
})

// Clément, 2026-12-03: a table that has to be scrolled cannot be understood.
// A message with a table may be as wide as the column allows (a message
// without one keeps its width), and each table opens in a window as a code
// block does, its header row staying in view. Tables only, not all markdown.
const tableHtml = (columns: number, rows: number): string =>
  `<table><caption>Servers</caption><thead><tr>${Array.from({ length: columns }, (_, i) => `<th>Column${String(i)}</th>`).join('')}</tr></thead><tbody>${Array.from(
    { length: rows },
    (_, row) =>
      `<tr>${Array.from({ length: columns }, (_, i) => `<td>unbreakablevalue${String(row)}x${String(i)}</td>`).join('')}</tr>`
  ).join('')}</tbody></table>`

test('a message with a table is as wide as the column allows, the page never scrolls sideways, and the table opens from a button reached by hover and keyboard', async ({
  app,
  browser,
  screen
}) => {
  const name = `Table wide ${String(Date.now())}`
  const roomId = await createRoom(name, 'wide tables')
  // About 20 words: longer than the cap of 520 px of an ordinary bubble
  const words = Array.from({ length: 40 }, () => 'wordy').join(' ')
  await aliceSaysFormatted(roomId, words, `<p>${words}</p>`)
  await aliceSaysFormatted(
    roomId,
    'Servers table',
    `<p>Servers table</p>${tableHtml(5, 2)}${tableHtml(2, 1)}`
  )
  await browser.setViewport({ width: 1440, height: 900 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByRole('table').first()).toBeVisible({
    timeout: 30_000
  })

  const layout = await browser.evaluate(() => {
    const bubbles = [
      ...document.querySelectorAll('[data-testid="message-bubble"]')
    ]
    const plain = bubbles.find(b => !b.querySelector('table'))!
    const withTable = bubbles.find(b => b.querySelector('table'))!
    const box = withTable.querySelector('[data-table-scroll]')!
    const list = withTable.closest('[data-testid="message"]')!.parentElement!
    return {
      plain: plain.getBoundingClientRect().width,
      table: withTable.getBoundingClientRect().width,
      column: list.getBoundingClientRect().width,
      tableRight: withTable.getBoundingClientRect().right,
      listRight: list.getBoundingClientRect().right,
      boxScrolls: box.scrollWidth > box.clientWidth + 1,
      pageFits: document.documentElement.scrollWidth <= window.innerWidth
    }
  })
  // Wider than the cap of a message without a table, within the column
  expect(layout.plain).toBeLessThanOrEqual(560)
  expect(layout.table).toBeGreaterThan(layout.plain + 80)
  expect(layout.tableRight).toBeLessThanOrEqual(layout.listRight + 1)
  expect(layout.pageFits).toBe(true)

  // Each of the two tables has a button; it shows on hover and on the keyboard
  const shown = (): Promise<boolean[]> =>
    browser.evaluate(() =>
      [...document.querySelectorAll('[data-testid="table-expand"]')].map(
        button => {
          const style = getComputedStyle(button)
          return style.opacity !== '0' && style.visibility !== 'hidden'
        }
      )
    )
  await expect(screen.getByTestId('table-expand')).toHaveCount(2)
  await browser.locator('[data-testid="composer-input"]').hover()
  expect(await shown()).toEqual([false, false])
  await browser.locator('[data-table-scroll]').first().hover()
  expect((await shown())[0]).toBe(true)

  // Keyboard only: Tab into the box of the table, then to its button, Enter
  await browser.locator('[data-testid="composer-input"]').hover()
  await browser.locator('[data-table-scroll]').first().focus()
  expect((await shown())[0]).toBe(true)
  const button = screen.getByTestId('table-expand').first()
  await browser.keyboard.press('Tab')
  await expect(button).toBeFocused()
  expect((await shown())[0]).toBe(true)
  await button.press('Enter')

  const dialog = screen.getByTestId('table-expand-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog.getByRole('table')).toHaveCount(1)
  await expect(dialog.getByRole('columnheader')).toHaveCount(5)
  await expect(dialog.getByText('Servers')).toBeVisible()
  // No Copy in the window of a table
  await expect(screen.getByTestId('code-expand-copy')).toHaveCount(0)
  // The second table opens from its own button
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('table-expand-dialog')).toHaveCount(0)
  // The focus is back on the button
  await expect(button).toBeFocused()
  await screen.getByTestId('table-expand').nth(1).click()
  await expect(
    screen.getByTestId('table-expand-dialog').getByRole('columnheader')
  ).toHaveCount(2)
  await screen.getByTestId('table-expand-close').click()
  await expect(screen.getByTestId('table-expand-dialog')).toHaveCount(0)
})

test('the window of a table keeps its header row in view, scrolls a wide table without shrinking it and takes the keyboard', async ({
  app,
  browser,
  screen
}) => {
  const name = `Table window ${String(Date.now())}`
  const roomId = await createRoom(name, 'tall tables')
  await aliceSaysFormatted(
    roomId,
    'Big table',
    `<p>Big table</p>${tableHtml(8, 60)}`
  )
  await browser.setViewport({ width: 390, height: 844 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByRole('table')).toBeVisible({ timeout: 30_000 })
  // A screen without hover: the button is there without a pointer
  await screen.getByTestId('table-expand').click()
  await expect(screen.getByTestId('table-expand-dialog')).toBeVisible()

  const measure = await browser.evaluate(() => {
    const dialog = document.querySelector(
      '[data-testid="table-expand-dialog"]'
    )!
    const table = dialog.querySelector('table')!
    const area = table.closest('[tabindex="0"]') as HTMLElement
    const before = table.getBoundingClientRect().width
    area.scrollTop = 600
    area.scrollLeft = 200
    const header = table.querySelector('th')!.getBoundingClientRect()
    const frame = area.getBoundingClientRect()
    return {
      areaScrollsSideways: area.scrollWidth > area.clientWidth + 1,
      areaScrollsDown: area.scrollHeight > area.clientHeight + 1,
      // Not shrunk to the width of the window
      tableWider: before > frame.width,
      headerInView: header.top >= frame.top - 1 && header.top <= frame.top + 4,
      stuck: area.scrollTop > 0,
      pageFits: document.documentElement.scrollWidth <= window.innerWidth
    }
  })
  expect(measure).toEqual({
    areaScrollsSideways: true,
    areaScrollsDown: true,
    tableWider: true,
    headerInView: true,
    stuck: true,
    pageFits: true
  })
  // The cells keep what they have in the message (padding, alignment, header
  // weight), real pixels here: the window once lost them to a local rule
  const cellStyles = await browser.evaluate(() => {
    const read = (root: ParentNode, tag: string): string[] => {
      const style = getComputedStyle(root.querySelector(tag)!)
      return [
        style.paddingTop,
        style.paddingRight,
        style.paddingBottom,
        style.paddingLeft,
        style.textAlign,
        style.verticalAlign,
        style.fontWeight
      ]
    }
    const message = document.querySelector('[data-table-scroll]')!
    const dialog = document.querySelector(
      '[data-testid="table-expand-dialog"]'
    )!
    return ['th', 'td'].map(tag => ({
      message: read(message, tag),
      window: read(dialog, tag)
    }))
  })
  for (const { message, window } of cellStyles) expect(window).toEqual(message)
  // The scroll area takes the keyboard: Tab from the close button lands on it
  await screen.getByTestId('table-expand-close').focus()
  await browser.keyboard.press('Tab')
  expect(
    await browser.evaluate(() =>
      document.activeElement?.contains(
        document.querySelector('[data-testid="table-expand-dialog"] table')
      )
    )
  ).toBe(true)
})
