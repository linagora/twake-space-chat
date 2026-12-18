import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { aliceSays, bobReadsUpToLast, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const LONG = 'A long message that fills several lines of the bubble. '.repeat(8)
const MESSAGES = 30

test('a reader at the bottom stays there, the last message whole, when a read receipt moves to it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Receipt moves ${stamp}`
  const roomId = await createRoom(name, `Anchor ${stamp}`)
  for (let index = 0; index < MESSAGES - 1; index += 1) {
    await aliceSays(roomId, `Mine ${String(index)} ${stamp} ${LONG}`)
  }
  await bobReadsUpToLast(roomId)
  const lastText = `Mine ${String(MESSAGES - 1)} ${stamp} ${LONG}`
  await aliceSays(roomId, lastText)
  await signIn({ app, browser, screen })
  await browser.evaluate(() => {
    const key = 'twake-chat.display'
    const kept = JSON.parse(localStorage.getItem(key) ?? '{}') as object
    localStorage.setItem(key, JSON.stringify({ ...kept, seenStyle: 'avatars' }))
  })
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await openRoom({ screen }, name)
  const last = screen.getByTestId('message').filter({ hasText: lastText })
  await expect(last).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('seen-by')).toHaveCount(1, {
    timeout: 30_000
  })
  await expect(last.getByTestId('seen-by')).toHaveCount(0)

  const anchor = () =>
    browser.evaluate(
      () =>
        getComputedStyle(
          document.querySelector('[data-testid="timeline"]') as Element
        ).overflowAnchor
    )
  const fromBottom = () =>
    browser.evaluate(() => {
      const timeline = document.querySelector(
        '[data-testid="timeline"]'
      ) as HTMLElement
      return timeline.scrollHeight - timeline.scrollTop - timeline.clientHeight
    })
  await expect.poll(fromBottom, { timeout: 15_000 }).toBeLessThan(16)
  expect(await anchor()).toBe('none')

  await bobReadsUpToLast(roomId)
  await expect(last.getByTestId('seen-by')).toBeVisible({ timeout: 30_000 })
  await new Promise(resolve => setTimeout(resolve, 1000))

  expect(await fromBottom()).toBeLessThan(16)
  expect(await anchor()).toBe('none')
  const [messageBottom, composerTop] = await browser.evaluate(() => {
    const message = Array.from(
      document.querySelectorAll('[data-testid="message"]')
    ).at(-1) as Element
    const composer = document.querySelector(
      '[data-testid="composer-input"]'
    ) as Element
    return [
      message.getBoundingClientRect().bottom,
      composer.getBoundingClientRect().top
    ]
  })
  expect(messageBottom).toBeLessThanOrEqual(composerTop)

  await browser.evaluate(() => {
    const timeline = document.querySelector('[data-testid="timeline"]')
    if (timeline) timeline.scrollTop = 0
  })
  await expect.poll(anchor, { timeout: 5_000 }).toBe('auto')
})
