import { type Browser, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { createRoom } from './rooms'

interface Focused {
  tag: string
  role: string | null
  label: string | null
  testId: string | null
  text: string
}

const focused = (browser: Browser): Promise<Focused> =>
  browser.evaluate(() => {
    const element = document.activeElement
    return {
      tag: element?.tagName ?? '',
      role: element?.getAttribute('role') ?? null,
      label: element?.getAttribute('aria-label') ?? null,
      testId: element?.getAttribute('data-testid') ?? null,
      text: (element?.textContent ?? '').slice(0, 200)
    }
  })

async function tabTo(
  what: string,
  browser: Browser,
  matches: (element: Focused) => boolean,
  maxStops = 80
): Promise<number> {
  const start = await focused(browser)
  const visited: string[] = [
    `from ${start.tag}[${start.role ?? ''}] ${start.label ?? start.text.slice(0, 30)}`
  ]
  for (let stops = 1; stops <= maxStops; stops += 1) {
    await browser.keyboard.press('Tab')
    const element = await focused(browser)
    if (matches(element)) return stops
    visited.push(
      `${element.tag}${element.role ? `[${element.role}]` : ''} ${
        element.label ?? element.testId ?? element.text.slice(0, 30)
      }`
    )
  }
  throw new Error(`Tab never reached ${what}: ${visited.join(' → ')}`)
}

test('a keyboard user reads, reacts and writes without the pointer', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Keys ${stamp}`
  await createRoom(name, `first message ${stamp}`, [])
  await signIn({ app, browser, screen })
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await browser.evaluate(() => {
    const top = document.createElement('a')
    top.href = '#'
    document.body.prepend(top)
    top.focus()
    top.remove()
  })
  await tabTo(
    'the skip link',
    browser,
    element => element.testId === 'skip-to-conversation',
    2
  )

  await tabTo('the search', browser, element => element.tag === 'INPUT')
  await browser.keyboard.type(name)
  await expect(
    screen.getByTestId('room-row').filter({ hasText: name })
  ).toBeVisible({ timeout: 30_000 })
  await tabTo('the room', browser, element => element.text.includes(name), 20)
  await browser.keyboard.press('Enter')
  await expect
    .poll(async () => {
      const element = await focused(browser)
      return element.tag === 'H1' && element.text.includes(name)
    })
    .toBe(true)

  await expect(screen.getByTestId('timeline')).toContainText(
    `first message ${stamp}`,
    { timeout: 30_000 }
  )
  await browser.evaluate(() => {
    document
      .querySelector<HTMLElement>('[data-testid="skip-to-conversation"]')
      ?.focus()
  })
  await browser.keyboard.press('Enter')
  await expect.poll(async () => (await focused(browser)).role).toBe('log')
  await browser.keyboard.press('ArrowUp')
  await expect.poll(async () => (await focused(browser)).role).toBe('article')
  const article = await focused(browser)
  expect(article.label).toContain(`first message ${stamp}`)

  await tabTo(
    'the actions of the message',
    browser,
    element => element.label === 'Message actions',
    6
  )
  await browser.keyboard.press('Enter')
  await expect(
    screen.getByRole('menu', { name: 'Message actions' })
  ).toBeVisible()
  await expect
    .poll(async () => (await focused(browser)).label)
    .toBe('React with 💜')
  await browser.keyboard.press('ArrowRight')
  expect((await focused(browser)).label).toBe('React with 👍')
  await browser.keyboard.press('ArrowLeft')
  await browser.keyboard.press('Enter')
  await expect(screen.getByTestId('reaction')).toContainText('💜')
  await tabTo('after the toolbar', browser, element => element.label !== null)
  expect((await focused(browser)).label).not.toMatch(
    /^React with|^More|^Reply|^Message actions/
  )

  await browser.keyboard.press('F6')
  const region = await focused(browser)
  expect(['HEADER', 'NAV', 'MAIN', 'ASIDE']).toContain(
    ['navigation', 'main', 'complementary'].includes(region.role ?? '')
      ? 'NAV'
      : region.testId === 'app-bar-region'
        ? 'HEADER'
        : region.tag
  )

  for (let presses = 0; presses < 5; presses += 1) {
    if ((await focused(browser)).tag === 'MAIN') break
    await browser.keyboard.press('F6')
  }
  expect((await focused(browser)).tag).toBe('MAIN')
  await tabTo(
    'the composer',
    browser,
    element => element.testId === 'composer-input'
  )
  await browser.keyboard.type(`by keyboard ${stamp}`)
  await browser.keyboard.press('Enter')
  await expect(screen.getByTestId('timeline')).toContainText(
    `by keyboard ${stamp}`
  )
  await expectNoAxeViolations(browser)
})

test('an icon button shows its name in a tooltip, on the keyboard as on hover, and Escape hides it', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  const newButton = screen.getByRole('button', { name: 'New conversation' })
  await expect(newButton).toBeVisible({ timeout: 30_000 })
  const tooltip = screen.getByRole('tooltip')

  await tabTo(
    'the new conversation button',
    browser,
    element => element.label === 'New conversation'
  )
  await expect(tooltip).toHaveText('New conversation')
  await expectNoAxeViolations(browser)
  await browser.keyboard.press('Escape')
  await expect(tooltip).toHaveCount(0)
  expect((await focused(browser)).label).toBe('New conversation')

  await expect(newButton).not.toHaveAttribute('title')
  await new Promise(resolve => setTimeout(resolve, 6000))
  await newButton.hover()
  await expect(tooltip).toHaveText('New conversation')
})

test('the emoji picker opens in its search field and a deleted message hands the keyboard to the next one', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Focus ${stamp}`
  await createRoom(name, `kept ${stamp}`, [])
  await signIn({ app, browser, screen })
  await screen
    .getByTestId('room-row')
    .filter({ hasText: name })
    .click({ timeout: 30_000 })
  await screen.getByTestId('composer-input').fill(`mine ${stamp}`)
  await screen.getByTestId('composer-send').click()
  const mine = screen
    .getByTestId('message')
    .filter({ hasText: `mine ${stamp}` })
  await expect(mine).toBeVisible({ timeout: 30_000 })

  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('more-reactions').click()
  await expect.poll(async () => (await focused(browser)).tag).toBe('INPUT')
  await browser.keyboard.press('Escape')
  await screen.getByRole('button', { name: 'Insert an emoji' }).click()
  await expect.poll(async () => (await focused(browser)).tag).toBe('INPUT')
  await browser.keyboard.press('Escape')

  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-delete').click()
  await screen.getByTestId('confirm-delete').click()
  await expect(screen.getByTestId('notice-deleted')).toBeVisible()
  await expect.poll(async () => (await focused(browser)).role).toBe('article')
})
