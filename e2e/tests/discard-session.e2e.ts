// /discardsession, a command of the client: it drops the encryption session
// the user sends with in the room, so that the next message goes out with a
// new one. The assistant asks for it when it no longer accepts the keys of a
// message. Nothing goes to the room.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('/discardsession sends the next message with a new session, and nothing to the room', async ({
  app,
  browser,
  screen
}) => {
  const name = `Discard ${String(Date.now())}`
  const roomId = await createRoom(name, 'Keys, please', [], {
    encrypted: true
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const input = screen.getByTestId('composer-input')
  const sent = (text: string) =>
    screen.getByTestId('message').filter({ hasText: text })
  /** Sends a text from the composer, then reads it as the server holds it. */
  const send = async (text: string): Promise<Record<string, unknown>> => {
    await input.fill(text)
    await screen.getByTestId('composer-send').click()
    // Shown at once, then on the server: no « sending » left
    await expect(sent(text)).toHaveCount(1)
    await expect(sent(text).getByTestId('message-sending')).toHaveCount(0)
    return bobReadsLastContent(roomId)
  }

  // Without the command, the messages go on with one session
  const first = await send('First')
  const second = await send('Second')
  expect(first.session_id).toEqual(expect.any(String))
  expect(second.session_id).toBe(first.session_id)

  await input.fill('/discardsession')
  await input.press('Enter')
  await expect(screen.getByTestId('message-notice')).toContainText(
    'Your next message in this conversation will use new keys.'
  )
  await expect(input).toHaveText('')
  await expect(sent('/discardsession')).toHaveCount(0)
  // The last event of the room is still the message before
  expect(await bobReadsLastContent(roomId)).toEqual(second)

  const third = await send('Third')
  expect(third).toHaveProperty('ciphertext')
  expect(third.session_id).toEqual(expect.any(String))
  expect(third.session_id).not.toBe(second.session_id)
})

test('/discardsession in a room that is not encrypted says so, and sends nothing', async ({
  app,
  browser,
  screen
}) => {
  const name = `Discard clear ${String(Date.now())}`
  const roomId = await createRoom(name, 'Nothing to hide')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const before = await bobReadsLastContent(roomId)

  const input = screen.getByTestId('composer-input')
  await input.fill('/discardsession')
  await input.press('Enter')
  await expect(screen.getByRole('alert')).toContainText(
    'This conversation is not encrypted.'
  )
  await expect(input).toHaveText('')
  expect(await bobReadsLastContent(roomId)).toEqual(before)
})
