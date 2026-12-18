import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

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

    await screen.getByTestId('open-settings').click()
    await screen.getByTestId('open-shortcuts').click()
    await screen.getByRole('button', { name: 'Change: Next channel' }).click()
    const recorder = screen.getByRole('textbox', { name: 'Next channel' })
    await expect(recorder).toBeFocused()
    await browser.keyboard.press('Control+b')
    await expect(recorder).toHaveAttribute('aria-invalid', 'true')
    await expect(
      screen.getByText('This shortcut is reserved by your browser or the app.')
    ).toBeVisible()
    await browser.keyboard.press('Alt+n')
    await expect(recorder).toHaveCount(0)
    await expect(screen.getByTestId('shortcut-nextRoom')).toContainText('N')
    await expect(screen.getByTestId('shortcut-reset-nextRoom')).toBeVisible()

    await screen.getByTestId('nav-chat').click()
    await openRoom({ screen }, other)
    await expect(browser).toHaveURL(roomUrl(otherId), { timeout: 30_000 })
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
    await browser.keyboard.press('Alt+ArrowUp')
    await expect(browser).toHaveURL(roomUrl(otherId), { timeout: 30_000 })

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
    await browser.keyboard.press('a')
    await expect(recorder).toHaveAttribute('aria-invalid', 'true')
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
