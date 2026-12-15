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

/** What has the focus, described the way a test can match it. */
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

/** Presses Tab until the focus matches, as a keyboard user would. */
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

// The main path with the keyboard only (phase 8): open a room, read its
// messages one by one, react, move between regions, write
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

  // From the top of the page, the first stop is the link past the list. The
  // new view puts the focus on its title (PaneHeader focusKey): the walk
  // starts from the top of the page instead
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

  // The room, found through the search of the list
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

  // The conversation is one stop; the arrows go through its messages
  await expect(screen.getByTestId('timeline')).toContainText(
    `first message ${stamp}`,
    { timeout: 30_000 }
  )
  // The skip link leads straight to the messages, past the room list
  await browser.evaluate(() => {
    document
      .querySelector<HTMLElement>('[data-testid="skip-to-conversation"]')
      ?.focus()
  })
  await browser.keyboard.press('Enter')
  await expect.poll(async () => (await focused(browser)).role).toBe('log')
  await browser.keyboard.press('ArrowUp')
  await expect.poll(async () => (await focused(browser)).role).toBe('article')
  // Read aloud with its text, not only the author and the time
  const article = await focused(browser)
  expect(article.label).toContain(`first message ${stamp}`)

  // Its actions are in the menu of its « … »: react from the toolbar at its
  // head, then leave the « … » in one Tab
  await tabTo(
    'the actions of the message',
    browser,
    element => element.label === 'Message actions',
    6
  )
  await browser.keyboard.press('Enter')
  // The menu opens on its first action, and has a name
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

  // F6 moves between the regions of the screen
  await browser.keyboard.press('F6')
  // A landmark: by its element or by its role
  const region = await focused(browser)
  expect(['HEADER', 'NAV', 'MAIN', 'ASIDE']).toContain(
    ['navigation', 'main', 'complementary'].includes(region.role ?? '')
      ? 'NAV'
      : // The region around the banner of the app bar
        region.testId === 'app-bar-region'
        ? 'HEADER'
        : region.tag
  )

  // F6 again until the conversation (app bar, list, bottom bar, main, details),
  // then write and send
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

  // Reached by Tab: the tip shows without a pointer (WCAG 1.4.13)
  await tabTo(
    'the new conversation button',
    browser,
    element => element.label === 'New conversation'
  )
  await expect(tooltip).toHaveText('New conversation')
  // Its colours hold AA while it shows
  await expectNoAxeViolations(browser)
  // Dismissed without moving the focus
  await browser.keyboard.press('Escape')
  await expect(tooltip).toHaveCount(0)
  expect((await focused(browser)).label).toBe('New conversation')

  // On hover too, in place of the title of the browser
  await expect(newButton).not.toHaveAttribute('title')
  // The notice above the list leaves after a few seconds and moves the
  // button: hover once it is still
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

  // The picker of the reactions: the search field has the keyboard
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('more-reactions').click()
  await expect.poll(async () => (await focused(browser)).tag).toBe('INPUT')
  await browser.keyboard.press('Escape')
  // The picker of the composer too
  await screen.getByRole('button', { name: 'Insert an emoji' }).click()
  await expect.poll(async () => (await focused(browser)).tag).toBe('INPUT')
  await browser.keyboard.press('Escape')

  // Deleted from its menu, the message leaves the keyboard on a message
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-delete').click()
  await screen.getByTestId('confirm-delete').click()
  await expect(screen.getByTestId('notice-deleted')).toBeVisible()
  await expect.poll(async () => (await focused(browser)).role).toBe('article')
})
