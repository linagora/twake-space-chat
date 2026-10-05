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
  await screen
    .getByTestId('room-row')
    .filter({ hasText: 'Child project 1' })
    .click({ timeout: 30_000 })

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
  await screen
    .getByTestId('room-row')
    .filter({ hasText: 'Child project 1' })
    .click({ timeout: 30_000 })

  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').click()

  await expect(screen.getByTestId('timeline')).toContainText(text)
})

test('the conversation reads like a chat, judged by an agent', async fixtures => {
  const { screen, agent } = fixtures
  await signIn(fixtures)
  await screen
    .getByTestId('room-row')
    .filter({ hasText: 'Child project 1' })
    .click({ timeout: 30_000 })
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
  await screen
    .getByTestId('room-row')
    .filter({ hasText: 'Child project 1' })
    .click({ timeout: 30_000 })

  await screen.getByTestId('thread-card').click()
  const panel = screen.getByTestId('thread-panel')
  await expect(panel).toContainText('Release plan for the quantum module')
  await expect(panel).toContainText('Thanks, shipping Friday')

  await panel.getByTestId('composer-input').fill(reply)
  await panel.getByTestId('composer-send').click()
  await expect(panel).toContainText(reply)
})

test('a reload keeps the session of the tab, without signing in again', async fixtures => {
  const { app, screen } = fixtures
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })

  await app.open('/')

  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('sign-in')).toBeHidden()
})
