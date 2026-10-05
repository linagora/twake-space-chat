import { test } from '@e2e-dev/web'
import { credentials, expect } from 'e2e'

// Needs the stack of docker/ (scripts/start.sh) and its demo data
async function signIn({
  app,
  screen
}: Parameters<Parameters<typeof test>[1]>[0]): Promise<void> {
  const alice = credentials.user('alice')
  await app.open('/')
  await screen.getByTestId('sign-in').click()
  await screen.getByLabel('Email Address').fill(alice.username)
  await screen.getByLabel('Password').fill(alice.password)
  await screen.getByRole('button', { name: 'Login' }).click()
}

/** The channel of the demo data (scripts/seed.mjs). */
async function openChildProject({
  screen
}: Parameters<Parameters<typeof test>[1]>[0]): Promise<void> {
  await screen
    .getByTestId('room-row')
    .filter({ hasText: 'Child project 1' })
    .click({ timeout: 30_000 })
}

test('a user signs in through the SSO and sees their conversations', async fixtures => {
  await signIn(fixtures)

  await expect(fixtures.screen.getByTestId('room-list')).toBeVisible({
    timeout: 30_000
  })
  await expect(fixtures.screen.getByTestId('room-row').first()).toBeVisible()
})

test('a new device unlocks itself with the key ToM keeps', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  // The outcome is announced, and no banner asks for the key
  await expect(screen.getByTestId('device-unlocked')).toBeAttached({
    timeout: 60_000
  })
  await expect(screen.getByTestId('security-banner')).toBeHidden()
  await expect(screen.getByTestId('keep-recovery-key')).toBeHidden()
})

test('a user reads a conversation, with its thread and its info panel', async fixtures => {
  const { screen } = fixtures
  await signIn(fixtures)
  await openChildProject(fixtures)

  await expect(screen.getByTestId('timeline')).toContainText(
    'Anyone has the budget file?'
  )
  await expect(screen.getByTestId('thread-card')).toContainText(
    'Release plan for the quantum module'
  )
  await expect(screen.getByTestId('info-panel')).toContainText(
    'Everything about project 1'
  )
})

test('a user sends a message', async fixtures => {
  const { screen } = fixtures
  const text = `e2e message ${String(Date.now())}`
  await signIn(fixtures)
  await openChildProject(fixtures)

  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').click()

  await expect(screen.getByTestId('timeline')).toContainText(text)
})

test('the conversation reads like a chat, judged by an agent', async fixtures => {
  const { screen, agent } = fixtures
  await signIn(fixtures)
  await openChildProject(fixtures)
  await expect(screen.getByTestId('timeline')).toContainText(
    'Anyone has the budget file?'
  )

  await agent.assert(
    'The screen shows a chat conversation named "Child project 1": a list of conversations on the left, messages in bubbles in the middle with a thread preview card under one message that says how many messages the thread has, a text field to write a message at the bottom, and a panel on the right with the name of the room and its number of members.'
  )
})

test('a user opens a thread from its card and replies in it', async fixtures => {
  const { screen } = fixtures
  const reply = `thread reply ${String(Date.now())}`
  await signIn(fixtures)
  await openChildProject(fixtures)

  await screen.getByTestId('thread-card').click()
  const panel = screen.getByTestId('thread-panel')
  await expect(panel).toContainText('Release plan for the quantum module')
  await expect(panel).toContainText('Thanks, shipping Friday')

  await panel.getByTestId('composer-input').fill(reply)
  await panel.getByTestId('composer-send').click()
  await expect(panel).toContainText(reply)
})

test('a user replies to, reacts to, edits and deletes their message', async fixtures => {
  const { screen } = fixtures
  const stamp = String(Date.now())
  const original = `typo ${stamp}`
  const fixed = `fixed ${stamp}`
  const answer = `answer ${stamp}`
  await signIn(fixtures)
  await openChildProject(fixtures)
  await screen.getByTestId('composer-input').fill(original)
  await screen.getByTestId('composer-send').click()
  // The reply sent later quotes it: keep it out
  const mine = screen.getByTestId('message').filter({
    hasText: new RegExp(`(typo|fixed) ${stamp}(?![\\s\\S]*answer)`)
  })
  await expect(mine).toContainText(original)

  // React, then take the reaction back
  await mine.hover()
  await mine.getByRole('button', { name: /👍/ }).click()
  await expect(mine.getByTestId('reaction')).toContainText('👍 1')
  await mine.getByTestId('reaction').click()
  await expect(mine.getByTestId('reaction')).toBeHidden()

  // Edit: the text is replaced, marked as edited, not sent twice
  await mine.hover()
  await mine.getByTestId('message-edit').click()
  await expect(screen.getByTestId('composer-context')).toBeVisible()
  await screen.getByTestId('composer-input').fill(fixed)
  await screen.getByTestId('composer-send').click()
  await expect(mine).toContainText(fixed)
  await expect(mine).toContainText('(edited)')
  await expect(screen.getByTestId('timeline')).not.toContainText(original)

  // Reply: the answer quotes the message
  await mine.hover()
  await mine.getByTestId('message-reply').click()
  await screen.getByTestId('composer-input').fill(answer)
  await screen.getByTestId('composer-send').click()
  const reply = screen.getByTestId('message').filter({ hasText: answer })
  await expect(reply.getByTestId('message-quote')).toContainText(fixed)

  // Delete, after a confirmation
  await mine.hover()
  await mine.getByTestId('message-delete').click()
  await screen.getByTestId('confirm-delete').click()
  await expect(mine).toHaveCount(0)
})

test('a reload keeps the session of the tab, without signing in again', async fixtures => {
  const { app, screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open('/')

  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('sign-in')).toBeHidden()
})
