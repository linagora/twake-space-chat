// Settings › Shortcuts (Clément, 2026-11-20): the user gives « Next
// channel » a key of their own, then moves down the room list with it and
// back up with Alt+↑; Alt+T opens the newest thread of the room in its
// window, Alt+Shift+T closes it (Alt+W until the review of PR #1392). Written for the nightly run (D616), never run on a
// pull request.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

/** The address of a room, its id encoded or not. */
const roomUrl = (roomId: string): RegExp => {
  const escape = (text: string): string =>
    text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(
    `/rooms/(${escape(roomId)}|${escape(encodeURIComponent(roomId))})([?/]|$)`
  )
}

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a key chosen in Settings moves to the next channel, Alt+T and Alt+Shift+T open and close a thread', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const threaded = `Keys thread ${stamp}`
  const other = `Keys other ${stamp}`
  const reply = `Keys reply ${stamp}`
  await createRoom(threaded, `Keys root ${stamp}`, [reply])
  const otherId = await createRoom(other, `Keys other root ${stamp}`)
  try {
    await signIn({ app, browser, screen })
    await expect(screen.getByTestId('room-list')).toBeVisible({
      timeout: 30_000
    })

    // Settings › Shortcuts: « Next channel » becomes Alt+N
    await screen.getByTestId('open-settings').click()
    await screen.getByTestId('open-shortcuts').click()
    // « Change: Next channel » opens a field named after the action
    await screen.getByRole('button', { name: 'Change: Next channel' }).click()
    const recorder = screen.getByRole('textbox', { name: 'Next channel' })
    await expect(recorder).toBeFocused()
    // A key of the app (bold) is refused in the helper text of the field
    await browser.keyboard.press('Control+b')
    await expect(recorder).toHaveAttribute('aria-invalid', 'true')
    await expect(
      screen.getByText('This shortcut is reserved by your browser or the app.')
    ).toBeVisible()
    await browser.keyboard.press('Alt+n')
    await expect(recorder).toHaveCount(0)
    // The key as the platform writes it (Alt or ⌥), the letter in any case
    await expect(screen.getByTestId('shortcut-nextRoom')).toContainText('N')
    await expect(screen.getByTestId('shortcut-reset-nextRoom')).toBeVisible()

    // Back to the rooms: Alt+N opens the room under the one shown
    await screen.getByTestId('nav-chat').click()
    await openRoom({ screen }, other)
    await expect(browser).toHaveURL(roomUrl(otherId), { timeout: 30_000 })
    // The rows on screen, in their order, each room once
    const below = await browser.evaluate(id => {
      const ids = [
        ...new Set(
          [...document.querySelectorAll<HTMLElement>('[data-select-id]')].map(
            row => row.dataset.selectId ?? ''
          )
        )
      ]
      return ids[ids.indexOf(id) + 1] ?? null
    }, otherId)
    expect(below).not.toBeNull()
    await browser.keyboard.press('Alt+n')
    await expect(browser).toHaveURL(roomUrl(below ?? ''), { timeout: 30_000 })
    // Alt+↑, its default key, goes back up
    await browser.keyboard.press('Alt+ArrowUp')
    await expect(browser).toHaveURL(roomUrl(otherId), { timeout: 30_000 })

    // Alt+T: the window of the newest thread of the room; Alt+Shift+T closes it
    await openRoom({ screen }, threaded)
    await expect(screen.getByTestId('timeline').first()).toContainText(
      `Keys root ${stamp}`,
      { timeout: 30_000 }
    )
    await browser.keyboard.press('Alt+t')
    const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
    await expect(threadWindow).toContainText(reply, { timeout: 30_000 })
    await browser.keyboard.press('Alt+Shift+T')
    await expect(screen.getByTestId('thread-panel')).toHaveCount(0)
  } finally {
    // The next test starts on the default keys
    await browser.evaluate(() => {
      localStorage.removeItem('twake-chat.shortcuts')
      return true
    })
  }
})

test('a second click on « Change » gives up the recording and keeps the old key', async ({
  app,
  browser,
  screen
}) => {
  try {
    await signIn({ app, browser, screen })
    await expect(screen.getByTestId('room-list')).toBeVisible({
      timeout: 30_000
    })
    await screen.getByTestId('open-settings').click()
    await screen.getByTestId('open-shortcuts').click()
    const row = screen.getByTestId('shortcut-nextRoom')
    const oldKey = await row.textContent()
    const change = screen.getByRole('button', { name: 'Change: Next channel' })
    await change.click()
    const recorder = screen.getByRole('textbox', { name: 'Next channel' })
    await expect(recorder).toBeFocused()
    // A letter alone is refused: the refusal shows in the field
    await browser.keyboard.press('a')
    await expect(recorder).toHaveAttribute('aria-invalid', 'true')
    // The second click on « Change » gives up: no field, no refusal, same key
    await change.click()
    await expect(recorder).toHaveCount(0)
    await expect(screen.getByRole('textbox')).toHaveCount(0)
    await expect(row).toHaveText(oldKey ?? '')
  } finally {
    await browser.evaluate(() => {
      localStorage.removeItem('twake-chat.shortcuts')
      return true
    })
  }
})
