// Small message fixes (#691, #692, #693, #699): the « @ » list takes a whole
// Matrix id, a deleted message keeps no reaction and is quoted as deleted,
// a thread with a formatted root is titled in plain text.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import {
  aliceSays,
  bobDeletes,
  bobReacts,
  bobReplies,
  bobSays,
  createRoom
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the « @ » list finds a person by a whole Matrix id', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`Mention id ${stamp}`, 'Who checks the release?')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Mention id ${stamp}`)

  await screen.getByTestId('composer-input').fill('@bob:loc')
  await expect(screen.getByTestId('mention-suggestion')).toContainText('bob')
})

test('a deleted message keeps no reaction, and a reply to it quotes « Message deleted »', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Deleted ${stamp}`
  const roomId = await createRoom(name, `Anchor ${stamp}`)
  const eventId = await bobSays(roomId, `Soon gone ${stamp}`)
  await bobReacts(roomId, eventId, '👍')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const message = screen
    .getByTestId('message')
    .filter({ hasText: `Soon gone ${stamp}` })
  await expect(message.getByTestId('reaction')).toContainText('👍', {
    timeout: 30_000
  })

  await bobDeletes(roomId, eventId)
  await bobReplies(roomId, eventId, `Late answer ${stamp}`)
  const answer = screen
    .getByTestId('message')
    .filter({ hasText: `Late answer ${stamp}` })
  await expect(answer.getByTestId('message-quote')).toContainText(
    'Message deleted',
    { timeout: 30_000 }
  )
  await expect(screen.getByTestId('reaction')).toHaveCount(0)
})

test('an own message once deleted shows « Message deleted » and its time, with no tick', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Deleted own ${stamp}`
  const text = `Mine soon gone ${stamp}`
  const roomId = await createRoom(name, `Anchor ${stamp}`)
  await aliceSays(roomId, text)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const mine = screen.getByTestId('message').filter({ hasText: text })
  await expect(mine.getByTestId('read-ticks')).toBeVisible({ timeout: 30_000 })

  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-delete').click()
  await screen.getByTestId('confirm-delete').click()

  const gone = screen
    .getByTestId('message')
    .filter({ hasText: 'Message deleted' })
  await expect(gone.getByTestId('notice-deleted')).toHaveText(
    'Message deleted',
    { timeout: 30_000 }
  )
  await expect(gone).toContainText(/\d{1,2}:\d{2}/)
  await expect(gone.getByTestId('read-ticks')).toHaveCount(0)
})

test('a thread whose root is formatted is titled in plain text', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Plain title ${stamp}`
  await createRoom(name, '**bold**', [`Reply ${stamp}`])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  // Titled by its root message (markdown stripped), « Thread » small under it
  await expect(threadWindow.getByRole('heading', { name: 'bold' })).toBeVisible(
    { timeout: 30_000 }
  )
  await expect(threadWindow.getByTestId('pane-subtitle')).toHaveText('Thread')
})
