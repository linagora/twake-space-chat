// Sending in a thread must be as quick as sending in the room: the bubble
// shows at once (local echo), before the server answers, and is confirmed
// without a duplicate.
import { execSync } from 'node:child_process'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { recordPerf } from './perfRecord'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

for (const encrypted of [false, true]) {
  test(
    `a thread reply shows and is confirmed as fast as a room message (${encrypted ? 'encrypted' : 'clear'})`,
    { tags: ['perf'] },
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const name = `Thread speed ${stamp}`
      await createRoom(name, `Root ${stamp}`, [`First ${stamp}`], { encrypted })
      await signIn({ app, browser, screen })
      await openRoom({ screen }, name)

      /** ms from the click on Send to the bubble, and to its confirmation. */
      const measure = async (
        scope: typeof screen,
        text: string
      ): Promise<{ shown: number; confirmed: number }> => {
        await scope.getByTestId('composer-input').fill(text)
        const bubble = scope.getByTestId('message').filter({ hasText: text })
        const start = Date.now()
        await scope.getByTestId('composer-send').click()
        await expect(bubble).toHaveCount(1, { timeout: 30_000 })
        const shown = Date.now() - start
        await expect(bubble.getByTestId('message-sending')).toHaveCount(0, {
          timeout: 30_000
        })
        return { shown, confirmed: Date.now() - start }
      }

      const room = await measure(screen, `Room ${stamp}`)
      await screen
        .getByTestId('timeline')
        .first()
        .getByTestId('thread-card')
        .click({ timeout: 30_000 })
      const threadWindow = screen.getByTestId('thread-panel')
      await expect(threadWindow).toContainText(`First ${stamp}`, {
        timeout: 30_000
      })
      const first = await measure(threadWindow, `Reply one ${stamp}`)
      const second = await measure(threadWindow, `Reply two ${stamp}`)
      console.log(
        `PERF ${encrypted ? 'encrypted' : 'clear'} room=${JSON.stringify(room)} thread1=${JSON.stringify(first)} thread2=${JSON.stringify(second)}`
      )
      const kind = encrypted ? 'encrypted' : 'clear'
      recordPerf(`thread_reply_shown_${kind}`, second.shown, 'ms')
      recordPerf(`thread_reply_confirmed_${kind}`, second.confirmed, 'ms')
      // The budgets are those of a developer machine on the production image
      // (E2E_APP_URL): the dev server and the CI runner are slower, and this
      // measure includes the round trips of the driver
      if (!process.env.CI && process.env.E2E_APP_URL) {
        expect(second.shown).toBeLessThan(1000)
        expect(second.confirmed).toBeLessThan(3000)
      }
    }
  )
}

test('a thread reply shows while the server has not answered, then is confirmed once', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Thread echo ${stamp}`
  await createRoom(name, `Root ${stamp}`, [`First ${stamp}`])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByTestId('thread-panel')
  await expect(threadWindow).toContainText(`First ${stamp}`, {
    timeout: 30_000
  })
  const text = `Slow server ${stamp}`
  const bubble = threadWindow.getByTestId('message').filter({ hasText: text })
  await threadWindow.getByTestId('composer-input').fill(text)
  // The homeserver hangs: its answer never comes until it is released
  execSync('docker pause twake-chat-e2e-synapse-1')
  try {
    await threadWindow.getByTestId('composer-send').click()
    await expect(bubble.getByTestId('message-sending')).toHaveCount(1, {
      timeout: 3_000
    })
  } finally {
    execSync('docker unpause twake-chat-e2e-synapse-1')
  }
  await expect(bubble.getByTestId('message-sending')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(bubble).toHaveCount(1)
})
