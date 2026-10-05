import { type test } from '@e2e-dev/web'
import { credentials, expect } from 'e2e'

import { findRoomId } from './rooms'

type Fixtures = Parameters<Parameters<typeof test>[1]>[0]

// Needs the stack of docker/ (scripts/start.sh) and its demo data
export async function signIn({ app, screen }: Fixtures): Promise<void> {
  const alice = credentials.user('alice')
  await app.open('/')
  await screen.getByTestId('sign-in').click()
  await screen.getByLabel('Email Address').fill(alice.username)
  await screen.getByLabel('Password').fill(alice.password)
  await screen.getByRole('button', { name: 'Login' }).click()
}

/**
 * « Child project 1 » of the demo data (scripts/seed.mjs), by its link: it
 * is only read; a test that writes opens a room of its own (`createRoom`).
 */
export async function openChildProject({
  app,
  screen
}: Fixtures): Promise<void> {
  const roomId = await findRoomId('Child project 1')
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  await expect(screen.getByTestId('timeline')).toBeVisible({ timeout: 30_000 })
}

export async function openRoom(
  { screen }: Fixtures,
  name: string
): Promise<void> {
  await screen
    .getByTestId('room-row')
    .filter({ hasText: name })
    .click({ timeout: 30_000 })
}
