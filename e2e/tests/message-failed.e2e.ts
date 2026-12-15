import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReads, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const SEND = '**/send/m.room.message/**'

test('a message that could not go is told « Not sent », sent once by Retry, dropped by Discard', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Not sent ${stamp}`
  const kept = `to send again ${stamp}`
  const dropped = `to drop ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  // The client in the page, as where there is no shared worker (D19): the
  // routes of the page see its requests
  await browser.addInitScript('delete window.SharedWorker')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await browser.route(SEND, route => route.abort())
  const send = async (text: string) => {
    await screen.getByTestId('composer-input').fill(text)
    await screen.getByTestId('composer-send').click()
    const message = screen.getByTestId('message').filter({ hasText: text })
    await expect(message.getByTestId('message-failed')).toContainText(
      'Not sent.',
      { timeout: 30_000 }
    )
    await expect(message.getByTestId('message-sending')).toHaveCount(0)
    return message
  }
  const keptMessage = await send(kept)
  const droppedMessage = await send(dropped)
  const failed = (message: typeof keptMessage) =>
    message.getByTestId('message-failed')
  await expect(
    failed(keptMessage).getByRole('button', { name: 'Retry' })
  ).toBeVisible()
  await expect(
    failed(droppedMessage).getByRole('button', { name: 'Discard' })
  ).toBeVisible()

  // Back online: Retry sends the first once, Discard drops the second
  await browser.unroute(SEND)
  await failed(keptMessage).getByRole('button', { name: 'Retry' }).click()
  await expect(failed(keptMessage)).toHaveCount(0, { timeout: 30_000 })
  await failed(droppedMessage).getByRole('button', { name: 'Discard' }).click()
  await expect(droppedMessage).toHaveCount(0)

  await expect
    .poll(async () => (await bobReads(roomId)).filter(b => b === kept).length, {
      timeout: 15_000
    })
    .toBe(1)
  expect(await bobReads(roomId)).not.toContain(dropped)
})
