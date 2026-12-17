import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const SEND = '**/send/m.room.message/**'

test('a message on its way shows a clock, then one tick once the server has it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Clock ${stamp}`
  const text = `on its way ${stamp}`
  await createRoom(name, 'Hello')
  await browser.addInitScript('delete window.SharedWorker')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  let release = () => {}
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  await browser.route(SEND, async route => {
    await held
    await route.continue()
  })
  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').click()

  const message = screen.getByTestId('message').filter({ hasText: text })
  await expect(message.getByRole('img', { name: 'Sending…' })).toBeVisible({
    timeout: 10_000
  })
  const bubble = message.getByTestId('message-bubble')
  const sendingHeight = (await bubble.boundingBox())?.height

  release()
  await expect(message.getByTestId('message-sending')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(message.getByRole('img', { name: 'Sent' })).toBeVisible()
  expect((await bubble.boundingBox())?.height).toBe(sendingHeight)
})
