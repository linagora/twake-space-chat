// What another member does to a message reaches an open conversation at
// once: the edit (m.replace), the reply with its quote, the deletion. Bob
// is the API (rooms.ts); alice reads in the app.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobEdits, bobDeletes, bobReplies, bobSays, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the edit, the reply and the deletion of someone else show at once, in the list too', async fixtures => {
  const { screen, browser } = fixtures
  const stamp = String(Date.now())
  const name = `Live edits ${stamp}`
  const original = `Meeting at 10 ${stamp}`
  const fixed = `Meeting at 11 ${stamp}`
  const answer = `Who brings coffee? ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  const eventId = await bobSays(roomId, original)
  await signIn(fixtures)
  await openRoom(fixtures, name)
  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(screen.getByTestId('timeline')).toContainText(original, {
    timeout: 30_000
  })

  // The edit: new text marked, the old one gone, the preview follows
  await bobEdits(roomId, eventId, fixed)
  const edited = screen.getByTestId('message').filter({ hasText: fixed })
  await expect(edited).toContainText('(edited)', { timeout: 30_000 })
  await expect(
    screen.getByTestId('message').filter({ hasText: original })
  ).toHaveCount(0)
  await expect(row.getByTestId('room-preview')).toContainText(fixed)

  // The reply quotes the edited text
  await bobReplies(roomId, eventId, answer)
  const reply = screen.getByTestId('message').filter({ hasText: answer })
  await expect(reply.getByTestId('message-quote')).toContainText(fixed, {
    timeout: 30_000
  })

  // The deletion: a notice in its place, the text nowhere on the page
  await bobDeletes(roomId, eventId)
  await expect(screen.getByTestId('notice-deleted')).toContainText(
    'Message deleted',
    { timeout: 30_000 }
  )
  await expect(reply.getByTestId('message-quote')).not.toContainText(fixed)
  // Not the live region, which announces what arrived (as redact-others)
  await expect(row.getByTestId('room-preview')).not.toContainText(fixed)
  await expect(screen.getByTestId('timeline')).not.toContainText(fixed)
  expect(
    await browser.evaluate(
      (text: string) =>
        [...document.querySelectorAll('body *')].some(
          element =>
            element.getAttribute('aria-live') === null &&
            element.closest('[aria-live]') === null &&
            element.children.length === 0 &&
            (element.textContent ?? '').includes(text)
        ),
      fixed
    )
  ).toBe(false)
})
