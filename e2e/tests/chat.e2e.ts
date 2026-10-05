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
