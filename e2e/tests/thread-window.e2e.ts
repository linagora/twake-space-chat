// A thread opens in a window over the room (DECISION.md D3), not in the side
// pane: it folds down to its header, comes back, and closes.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a thread opens in a window that folds down and closes', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const room = `Window ${stamp}`
  const reply = `Window reply ${stamp}`
  await createRoom(room, `Window root ${stamp}`, [reply])
  await signIn(fixtures)
  await openRoom(fixtures, room)

  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByRole('dialog', { name: 'Thread' })
  await expect(threadWindow).toHaveAttribute('data-testid', 'thread-panel')
  await expect(threadWindow).toContainText(reply, { timeout: 30_000 })
  // The room stays beside it: its composer is still there
  await expect(screen.getByTestId('composer').first()).toBeVisible()

  // Folded: the header only
  await threadWindow
    .getByRole('button', { name: 'Minimize the thread' })
    .click()
  await expect(threadWindow).toHaveAttribute('data-minimized', 'true')
  await expect(threadWindow.getByTestId('timeline')).toBeHidden()
  await threadWindow.getByRole('button', { name: 'Restore the thread' }).click()
  await expect(threadWindow.getByText(reply)).toBeVisible()

  await threadWindow.getByRole('button', { name: 'Close' }).click()
  await expect(screen.getByTestId('thread-panel')).toHaveCount(0)
})

test('the thread window stays open while the user moves to another room', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const room = `Window stays ${stamp}`
  const other = `Window elsewhere ${stamp}`
  const answer = `Answer from elsewhere ${stamp}`
  await createRoom(room, `Window stays root ${stamp}`, [`First ${stamp}`])
  await createRoom(other, `Elsewhere root ${stamp}`)
  await signIn(fixtures)
  await openRoom(fixtures, room)

  await screen
    .getByTestId('timeline')
    .first()
    .getByTestId('thread-card')
    .click({ timeout: 30_000 })
  const threadWindow = screen.getByTestId('thread-panel')
  await expect(threadWindow).toContainText(`First ${stamp}`, {
    timeout: 30_000
  })

  // Another room on screen: the window stays, and answers in its own thread
  await openRoom(fixtures, other)
  await expect(threadWindow).toContainText(`First ${stamp}`)
  await threadWindow.getByTestId('composer-input').fill(answer)
  await threadWindow.getByTestId('composer-send').click()
  await expect(threadWindow).toContainText(answer, { timeout: 30_000 })
  await expect(screen.getByTestId('timeline').first()).not.toContainText(
    answer
  )

  await threadWindow.getByRole('button', { name: 'Close' }).click()
  await expect(threadWindow).toHaveCount(0)
})
