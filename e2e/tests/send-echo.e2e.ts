import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const SEND = '**/send/m.room.message/**'

test('a sent message shows at once, before the server answers', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Echo ${stamp}`
  const text = `at once ${stamp}`
  await createRoom(name, 'Hello')
  // The client in the page, as where there is no shared worker (D19): the
  // routes of the page see its requests
  await browser.addInitScript('delete window.SharedWorker')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  // The server holds the message until released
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
  await expect(message).toBeVisible({ timeout: 1_000 })

  release()
  await expect(message.getByTestId('message-sending')).toHaveCount(0, {
    timeout: 30_000
  })
})
