// What another member does to a message reaches an open conversation at
// once: the edit (m.replace), the reply with its quote, the deletion, kept
// after a reload; in a thread too. Bob is the API (rooms.ts); alice reads in
// the app. And alice's own edit goes out as other clients read it.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, signIn } from './flows'
import {
  aliceSays,
  bobEdits,
  bobDeletes,
  bobReadsLastContent,
  bobReplies,
  bobSays,
  createRoom
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the edit, the reply and the deletion of someone else show at once, in the list too, and the deletion stays after a reload', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Live edits ${stamp}`
  const original = `Meeting at 10 ${stamp}`
  const fixed = `Meeting at 11 ${stamp}`
  const answer = `Who brings coffee? ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  const eventId = await bobSays(roomId, original)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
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
  // A click on the quote goes to bob's message (the reply holds its text too)
  await reply.getByTestId('message-quote').click()
  await expect(
    screen.getByTestId('message').filter({ hasText: fixed, hasNotText: answer })
  ).toHaveAttribute('data-highlighted', 'true')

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
  expect(await shownOutsideLiveRegion({ browser }, fixed)).toBe(false)

  // After a reload, from what the device kept: still gone
  await browser.reload()
  await expect(reply).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('notice-deleted')).toContainText(
    'Message deleted',
    { timeout: 30_000 }
  )
  await expect(reply.getByTestId('message-quote')).not.toContainText(fixed)
  await expect(row.getByTestId('room-preview')).not.toContainText(fixed)
  await expect(screen.getByTestId('timeline')).not.toContainText(fixed)
  expect(await shownOutsideLiveRegion({ browser }, fixed)).toBe(false)
})

test('an edit alice makes in the app reaches the server as an m.replace with the new text', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Own edit ${stamp}`
  const original = `Lunch at noon ${stamp}`
  const fixed = `Lunch at one ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  const eventId = await aliceSays(roomId, original)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const mine = screen.getByTestId('message').filter({ hasText: original })
  await expect(mine).toBeVisible({ timeout: 30_000 })
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-edit').click()
  await screen.getByTestId('composer-input').fill(fixed)
  await screen.getByTestId('composer-send').click()
  await expect(
    screen.getByTestId('message').filter({ hasText: fixed })
  ).toContainText('(edited)', { timeout: 30_000 })

  // What the other clients read: a replacement of that message, with its
  // new text (the screen shows « (edited) » before the server has it)
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 30_000 })
    .toMatchObject({
      'm.new_content': { body: fixed },
      'm.relates_to': { rel_type: 'm.replace', event_id: eventId }
    })
})

test("in a thread, bob's edit and deletion of a reply update the thread window and its card", async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Thread edits ${stamp}`
  const original = `Deploy on Monday ${stamp}`
  const fixed = `Deploy on Tuesday ${stamp}`
  const roomId = await createRoom(name, 'Hello')
  const rootId = await bobSays(roomId, `Release plan ${stamp}`)
  await bobSays(roomId, `First thoughts ${stamp}`, rootId)
  const replyId = await bobSays(roomId, original, rootId)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // The card counts the replies (no preview since the Figma row of
  // 2026-11-25); the window opens from it. One thread, one card: not the
  // order of the timelines, which the window adds to
  const card = screen.getByTestId('thread-card')
  await expect(card).toContainText('2 comments', { timeout: 30_000 })
  await card.click()
  const thread = screen.getByTestId('thread-panel').getByTestId('timeline')
  await expect(thread).toContainText(original, { timeout: 30_000 })

  // The edit: in the window; on the card, no new comment
  await bobEdits(roomId, replyId, fixed)
  await expect(
    thread.getByTestId('message').filter({ hasText: fixed })
  ).toContainText('(edited)', { timeout: 30_000 })
  await expect(thread).not.toContainText(original)
  await expect(card).toContainText('2 comments')
  await expect(card).not.toContainText(original)

  // The deletion: a notice in the window, the text gone from both
  await bobDeletes(roomId, replyId)
  await expect(thread.getByTestId('notice-deleted')).toContainText(
    'Message deleted',
    { timeout: 30_000 }
  )
  await expect(thread).not.toContainText(fixed)
  await expect(card).not.toContainText(fixed)
})

/**
 * Whether `text` is shown anywhere on the page but the live region, which
 * announces what arrived (as redact-others): a preview, a quote, a tooltip.
 */
function shownOutsideLiveRegion(
  { browser }: Pick<Fixtures, 'browser'>,
  text: string
): Promise<boolean> {
  return browser.evaluate(
    (searched: string) =>
      [...document.querySelectorAll('body *')].some(
        element =>
          element.getAttribute('aria-live') === null &&
          element.closest('[aria-live]') === null &&
          element.children.length === 0 &&
          (element.textContent ?? '').includes(searched)
      ),
    text
  )
}
