// Polls (DECISION.md D54, MSC3381): created in the composer, edited until a
// vote (D414), voted, ended, never forwarded (D413);
// in a room and in a space, which is also a channel.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, type Fixtures } from './flows'
import {
  aliceBroadcastBobJoined,
  bobBroadcastAliceJoined,
  bobReadsLastPoll,
  bobStartsPoll,
  bobVotes,
  createRoom,
  createSpaceWithChannel
} from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

type Screen = Fixtures['screen']

/** Alice writes a poll in the open room. */
async function createPoll(
  screen: Screen,
  question: string,
  answers: readonly string[],
  isMultiple = false,
  isAnonymous = false
): Promise<void> {
  // In the menu of the « + »
  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-poll').click()
  await screen.getByTestId('poll-question').fill(question)
  for (const [index, answer] of answers.entries()) {
    if (index >= 2) await screen.getByTestId('poll-add-answer').click()
    await screen.getByTestId('poll-answer-field').nth(index).fill(answer)
  }
  if (isMultiple) await screen.getByTestId('poll-multiple').check()
  if (isAnonymous) await screen.getByTestId('poll-anonymous').check()
  await screen.getByTestId('poll-submit').click()
}

test('alice creates a poll, bob and alice vote, alice ends it', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Poll ${stamp}`
  const question = `Lunch ${stamp}?`
  const roomId = await createRoom(name, 'Who is hungry')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await createPoll(screen, question, ['Pizza', 'Sushi', 'Salad'])
  const poll = screen.getByTestId('poll').filter({ hasText: question })
  await expect(poll.getByTestId('poll-answer')).toHaveCount(3)

  // Bob votes from another client, under the names Element uses
  const { pollId, answerIds } = await bobReadsLastPoll(roomId)
  await bobVotes(roomId, pollId, answerIds[1] ?? '')
  await expect(poll.getByTestId('poll-summary')).toHaveText('1 vote')

  await poll.getByTestId('poll-answer').first().click()
  await expect(poll.getByTestId('poll-answer').first()).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(poll.getByTestId('poll-summary')).toHaveText('2 votes')

  await poll.getByTestId('poll-end').click()
  await screen.getByTestId('confirm').click()
  await expect(poll.getByTestId('poll-summary')).toHaveText(
    'Poll ended · 2 votes'
  )
  await expect(poll.getByTestId('poll-end')).toHaveCount(0)

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-preview')).toHaveText(question)
})

test('alice creates a poll of several answers and picks two', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Poll multiple ${stamp}`
  const question = `Drinks ${stamp}?`
  await createRoom(name, 'Who is thirsty')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await createPoll(screen, question, ['Tea', 'Coffee', 'Juice'], true)
  const poll = screen.getByTestId('poll').filter({ hasText: question })
  const answers = poll.getByTestId('poll-answer')
  await expect(answers.first()).toBeEnabled({ timeout: 15_000 })
  await answers.nth(0).click()
  await expect(answers.nth(0)).toHaveAttribute('aria-pressed', 'true')
  await answers.nth(2).click()
  await expect(answers.nth(2)).toHaveAttribute('aria-pressed', 'true')
  await expect(answers.nth(0)).toHaveAttribute('aria-pressed', 'true')
  await expect(poll.getByTestId('poll-summary')).toHaveText(
    'Several answers allowed · 1 vote'
  )

  // Pressed again, an answer is taken off, the other stays
  await answers.nth(0).click()
  await expect(answers.nth(0)).toHaveAttribute('aria-pressed', 'false')
  await expect(answers.nth(2)).toHaveAttribute('aria-pressed', 'true')
})

test('alice edits her poll until someone votes, never forwards it (D414)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Poll edit ${stamp}`
  const question = `Edit ${stamp}?`
  const roomId = await createRoom(name, 'Who is hungry')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await createPoll(screen, question, ['Pizza', 'Sushi'])
  const mine = screen.getByTestId('message').filter({ hasText: question })
  await expect(mine.getByTestId('poll')).toBeVisible()
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await screen.getByTestId('message-edit').click()
  // The same form, filled with the poll
  await expect(screen.getByTestId('poll-question')).toHaveValue(question)
  await screen.getByTestId('poll-answer-field').nth(1).fill('Salad')
  await screen.getByTestId('poll-submit').click()
  const poll = mine.getByTestId('poll')
  await expect(poll.getByTestId('poll-answer').nth(1)).toContainText('Salad')

  // Once someone voted, the ids of the answers stay: no more edit
  const { pollId, answerIds } = await bobReadsLastPoll(roomId)
  await bobVotes(roomId, pollId, answerIds[0] ?? '')
  await expect(poll.getByTestId('poll-summary')).toHaveText('1 vote')
  await mine.getByTestId('message-hover').hover()
  await mine.getByTestId('message-more').click()
  await expect(screen.getByTestId('message-edit')).toHaveCount(0)
  await expect(screen.getByTestId('message-forward')).toHaveCount(0)
})

test('a channel of a space takes a poll too', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const question = `Offsite ${stamp}?`
  await createSpaceWithChannel(`Poll space ${stamp}`, `Poll channel ${stamp}`)
  await signIn({ app, browser, screen })
  // The space itself is no conversation (D170)
  await openRoom({ screen }, `Poll channel ${stamp}`)

  // In the menu of the « + »
  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-poll').click()
  await screen
    .getByRole('dialog')
    .getByRole('button', { name: 'Close' })
    .click()
  await createPoll(screen, question, ['June', 'July'])
  const poll = screen.getByTestId('poll').filter({ hasText: question })
  await poll.getByTestId('poll-answer').last().click()
  await expect(poll.getByTestId('poll-summary')).toHaveText('1 vote')
})

test('in a broadcast channel made before D54, a poll of a moderator lets everyone vote', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Poll open ${stamp}`
  const question = `Open ${stamp}?`
  const roomId = await aliceBroadcastBobJoined(name)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await createPoll(screen, question, ['Yes', 'No'])
  const poll = screen.getByTestId('poll').filter({ hasText: question })
  // Sent: the levels go down first, then the poll goes out
  await expect(poll.getByTestId('poll-answer').first()).toBeEnabled({
    timeout: 15_000
  })
  // The levels of the vote were lowered with the poll: bob, a member, votes
  const { pollId, answerIds } = await bobReadsLastPoll(roomId)
  await bobVotes(roomId, pollId, answerIds[0] ?? '')
  await expect(poll.getByTestId('poll-summary')).toHaveText('1 vote')
})

test('a poll shows who voted unless anonymous; only its author ends it (Dxxx)', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Poll voters ${stamp}`
  const open = `Open vote ${stamp}?`
  const secret = `Secret vote ${stamp}?`
  const theirs = `Bob asks ${stamp}?`
  const roomId = await createRoom(name, 'Votes')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // Who voted shows beside the votes of the answer
  await createPoll(screen, open, ['Yes', 'No'])
  const shown = screen.getByTestId('poll').filter({ hasText: open })
  await expect(shown.getByTestId('poll-answer')).toHaveCount(2)
  const first = await bobReadsLastPoll(roomId)
  await bobVotes(roomId, first.pollId, first.answerIds[0] ?? '')
  await expect(shown.getByTestId('poll-voters')).toHaveCount(1, {
    timeout: 30_000
  })

  // Anonymous: the votes count, nobody shows
  await createPoll(screen, secret, ['Yes', 'No'], false, true)
  const hidden = screen.getByTestId('poll').filter({ hasText: secret })
  await expect(hidden.getByTestId('poll-answer')).toHaveCount(2)
  const second = await bobReadsLastPoll(roomId)
  await bobVotes(roomId, second.pollId, second.answerIds[0] ?? '')
  await expect(hidden.getByTestId('poll-summary')).toHaveText('1 vote', {
    timeout: 30_000
  })
  await expect(hidden.getByTestId('poll-voters')).toHaveCount(0)

  // The poll of bob: alice, owner of the room, may not end it
  await bobStartsPoll(roomId, theirs, ['Monday', 'Friday'])
  const others = screen.getByTestId('poll').filter({ hasText: theirs })
  await expect(others.getByTestId('poll-answer')).toHaveCount(2, {
    timeout: 30_000
  })
  await expect(others.getByTestId('poll-end')).toHaveCount(0)
})

test('in a broadcast channel made before D54, a member sees the poll of another but may not vote', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Poll broadcast ${stamp}`
  const question = `Townhall ${stamp}?`
  const roomId = await bobBroadcastAliceJoined(name)
  await bobStartsPoll(roomId, question, ['Monday', 'Friday'])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const poll = screen.getByTestId('poll').filter({ hasText: question })
  await expect(poll.getByTestId('poll-answer').first()).toBeDisabled()
  await expect(poll).toContainText(
    'Only the people who may post here can vote.'
  )
})

test('a poll stays inside its bubble on a narrow screen', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Narrow poll ${stamp}`
  const question = `Where do we eat ${stamp}?`
  const roomId = await createRoom(name, 'Lunch soon')
  await bobStartsPoll(roomId, question, [
    'The pizzeria at the corner of the street in front of the station',
    'Sushi'
  ])
  await browser.setViewport({ width: 360, height: 700 })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const poll = screen.getByTestId('poll').filter({ hasText: question })
  await expect(poll.getByTestId('poll-answer')).toHaveCount(2)

  // Its right edge, and its widest answer, against the bubble around it
  const overflow = await browser.evaluate(text => {
    const card = [...document.querySelectorAll('[data-testid="poll"]')].find(
      element => element.textContent?.includes(text)
    )
    let bubble = card?.parentElement ?? null
    while (
      bubble &&
      getComputedStyle(bubble).backgroundColor === 'rgba(0, 0, 0, 0)'
    )
      bubble = bubble.parentElement
    // Not found: fails below
    if (!card || !bubble) return 9999
    const right = Math.max(
      card.getBoundingClientRect().right,
      ...[...card.querySelectorAll('button')].map(
        button => button.getBoundingClientRect().right
      )
    )
    return Math.round(right - bubble.getBoundingClientRect().right)
  }, question)
  expect(overflow).toBeLessThanOrEqual(0)
  await browser.setViewport({ width: 1280, height: 720 })
})

test('the question and the answers of a new poll stop at 150 characters', async ({
  app,
  browser,
  screen
}) => {
  const name = `Poll length ${String(Date.now())}`
  await createRoom(name, 'Long texts')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-attach').click()
  await screen.getByTestId('composer-poll').click()
  const long = 'a'.repeat(200)
  await screen.getByTestId('poll-question').fill(long)
  await screen.getByTestId('poll-answer-field').first().fill(long)
  await expect(screen.getByTestId('poll-question')).toHaveValue('a'.repeat(150))
  await expect(screen.getByTestId('poll-answer-field').first()).toHaveValue(
    'a'.repeat(150)
  )
  await expect(screen.getByText('150/150').first()).toBeVisible()
})

test('a long answer of another client stays three lines', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Long poll ${stamp}`
  const question = `Long answers ${stamp}?`
  const roomId = await createRoom(name, 'Lorem ipsum')
  const long =
    'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(20)
  await bobStartsPoll(roomId, question, [long, 'Short'])
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  const poll = screen.getByTestId('poll').filter({ hasText: question })
  const answer = poll.getByTestId('poll-answer').first()
  await expect(answer).toHaveCount(1)

  // Three lines of text and the padding of the button, never the whole text
  expect((await answer.boundingBox())?.height ?? 999).toBeLessThan(120)
})

// D534, « the first use does not wait »: the poll dialog was fetched on idle, so
// its first opening in a page that is a few seconds old is as quick as the next
// ones (~30 ms), not held ~300 ms behind a placeholder by React.lazy
test('the first opening of the poll dialog, once the page is a few seconds old, waits for nothing', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Poll first ${stamp}`
  await createRoom(name, 'Who is hungry')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  // The idle prefetch runs at 5 s at the latest
  await browser.evaluate(
    () => new Promise(resolve => setTimeout(resolve, 7000))
  )
  await screen.getByTestId('composer-attach').click()
  await expect(screen.getByTestId('composer-poll')).toBeVisible()

  // From the click on « Poll » to the first frame that holds its question
  await browser.evaluate(() => {
    const w = window as unknown as { pollOpenedIn?: number }
    document.addEventListener(
      'click',
      () => {
        const start = performance.now()
        const seen = new MutationObserver(() => {
          if (!document.querySelector('[data-testid="poll-question"]')) return
          w.pollOpenedIn = performance.now() - start
          seen.disconnect()
        })
        seen.observe(document.body, { childList: true, subtree: true })
      },
      { capture: true, once: true }
    )
  })
  await screen.getByTestId('composer-poll').click()
  await expect(screen.getByTestId('poll-question')).toBeVisible()

  const openedIn = await browser.evaluate(
    () => (window as unknown as { pollOpenedIn?: number }).pollOpenedIn
  )
  // Measured on the production image: 329 ms behind the placeholder, 32 ms warm
  expect(openedIn).toBeLessThan(150)
})
