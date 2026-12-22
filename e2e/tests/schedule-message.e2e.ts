import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom, lastContentAs, login } from './rooms'

const HOMESERVER = 'http://127.0.0.1:8008'
const DELAYED = '/_matrix/client/unstable/org.matrix.msc4140'
const MINUTE = 60_000

interface Delayed {
  delay_id: string
  room_id: string
  type: string
  state_key?: string
  content: Record<string, unknown>
}

async function aliceScheduledIn(roomId: string): Promise<Delayed[]> {
  const response = await fetch(`${HOMESERVER}${DELAYED}/delayed_events`, {
    headers: { authorization: `Bearer ${await login('alice')}` }
  })
  const json = (await response.json()) as {
    delayed_events?: Delayed[]
    scheduled?: Delayed[]
  }
  return (json.delayed_events ?? json.scheduled ?? []).filter(
    event => event.room_id === roomId && event.type === 'm.room.message'
  )
}

async function aliceSchedulesElsewhere(
  roomId: string,
  text: string,
  delay: number
): Promise<void> {
  const response = await fetch(
    `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/e2e${String(Date.now())}?org.matrix.msc4140.delay=${String(delay)}`,
    {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${await login('alice')}`
      },
      body: JSON.stringify({ msgtype: 'm.text', body: text })
    }
  )
  if (!response.ok) throw new Error(await response.text())
}

function fieldValue(at: number): string {
  const date = new Date(at)
  const two = (value: number): string => String(value).padStart(2, '0')
  return `${String(date.getFullYear())}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`
}

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('alice schedules a message, finds it in the scheduled messages, and it survives a reload', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Schedule ${stamp}`
  const text = `later ${stamp}`
  const roomId = await createRoom(name, `Seed ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer-scheduled')).toHaveCount(0)

  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').click({ button: 'right' })
  await expect(screen.getByTestId('composer-send-silently')).toBeVisible()
  const entry = screen.getByTestId('composer-schedule')
  await expect(entry).toHaveText('Schedule message')
  await entry.click()

  const dialog = screen.getByTestId('schedule-dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toContainText(
    Intl.DateTimeFormat().resolvedOptions().timeZone
  )
  await screen.getByTestId('schedule-cancel').click()
  await expect(dialog).toHaveCount(0)
  await expect(screen.getByTestId('composer-input')).toHaveText(text)
  expect(await aliceScheduledIn(roomId)).toEqual([])

  await screen.getByTestId('composer-send').click({ button: 'right' })
  await entry.click()
  await screen
    .getByTestId('schedule-when')
    .fill(fieldValue(Date.now() + 120 * MINUTE))
  await screen.getByTestId('schedule-confirm').click()
  await expect(screen.getByTestId('schedule-done-toast')).toBeVisible()
  await expect(screen.getByTestId('composer-input')).toHaveText('')
  await expect(
    screen.getByTestId('message').filter({ hasText: text })
  ).toHaveCount(0)
  const [held] = await aliceScheduledIn(roomId)
  expect(held?.content.body).toBe(text)

  await screen.getByTestId('composer-scheduled').click()
  const item = screen.getByTestId('scheduled-message').filter({ hasText: text })
  await expect(item).toBeVisible()
  await screen.getByTestId('scheduled-back').click()
  await expect(screen.getByTestId('composer-input')).toBeVisible()

  await browser.reload()
  await screen.getByTestId('composer-scheduled').click({ timeout: 30_000 })
  await expect(item).toBeVisible()
})

test('alice edits, moves, then cancels a scheduled message; the button goes with the last one', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Schedule edit ${stamp}`
  const text = `first words ${stamp}`
  const edited = `better words ${stamp}`
  const roomId = await createRoom(name, `Seed ${stamp}`)
  await aliceSchedulesElsewhere(roomId, text, 120 * MINUTE)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-scheduled').click({ timeout: 30_000 })
  const item = screen.getByTestId('scheduled-message')
  await expect(item).toHaveCount(1)
  await expect(item).toContainText(text)

  await item.getByTestId('scheduled-edit').click()
  await screen.getByTestId('scheduled-edit-text').fill(edited)
  await screen.getByTestId('scheduled-save').click()
  await expect(item).toContainText(edited)
  await expect(item).toHaveCount(1)
  expect((await aliceScheduledIn(roomId)).map(e => e.content.body)).toEqual([
    edited
  ])

  await item.getByTestId('scheduled-reschedule').click()
  await screen
    .getByTestId('schedule-when')
    .fill(fieldValue(Date.now() + 300 * MINUTE))
  await screen.getByTestId('schedule-confirm').click()
  await expect(screen.getByTestId('schedule-dialog')).toHaveCount(0)
  await expect(item).toHaveCount(1)
  await expect(item).toContainText(edited)
  const [moved] = await aliceScheduledIn(roomId)
  expect(moved?.content.body).toBe(edited)

  await item.getByTestId('scheduled-cancel').click()
  await expect(item).toHaveCount(0)
  expect(await aliceScheduledIn(roomId)).toEqual([])
  await screen.getByTestId('scheduled-back').click()
  await expect(screen.getByTestId('composer-input')).toBeVisible()
  await expect(screen.getByTestId('composer-scheduled')).toHaveCount(0)
  await expect(
    screen.getByTestId('message').filter({ hasText: stamp }).filter({
      hasText: 'words'
    })
  ).toHaveCount(0)
})

test('« Send now » delivers a scheduled message as a regular one', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Schedule now ${stamp}`
  const text = `right away ${stamp}`
  const roomId = await createRoom(name, `Seed ${stamp}`)
  await aliceSchedulesElsewhere(roomId, text, 120 * MINUTE)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-scheduled').click({ timeout: 30_000 })
  await screen
    .getByTestId('scheduled-message')
    .getByTestId('scheduled-send-now')
    .click()
  await expect(screen.getByTestId('scheduled-message')).toHaveCount(0)
  await screen.getByTestId('scheduled-back').click()

  await expect(
    screen.getByTestId('message').filter({ hasText: text })
  ).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('composer-scheduled')).toHaveCount(0)
  expect((await lastContentAs(await login('alice'), roomId)).body).toBe(text)
  expect(await aliceScheduledIn(roomId)).toEqual([])
})

test('a message delivered at its time shows in the open room, and the button goes', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Schedule due ${stamp}`
  const text = `on time ${stamp}`
  const roomId = await createRoom(name, `Seed ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await expect(screen.getByTestId('composer-input')).toBeVisible()
  await aliceSchedulesElsewhere(roomId, text, 20_000)

  await expect(
    screen.getByTestId('message').filter({ hasText: text })
  ).toBeVisible({ timeout: 60_000 })
  await expect(screen.getByTestId('composer-scheduled')).toHaveCount(0)
})

test('a moment beyond what the server allows keeps the draft and says why', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Schedule far ${stamp}`
  const text = `next week ${stamp}`
  const roomId = await createRoom(name, `Seed ${stamp}`)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').click({ button: 'right' })
  await screen.getByTestId('composer-schedule').click()
  await screen
    .getByTestId('schedule-when')
    .fill(fieldValue(Date.now() + 7 * 24 * 60 * MINUTE))
  await screen.getByTestId('schedule-confirm').click()

  await expect(screen.getByTestId('schedule-failed-toast')).toBeVisible()
  await expect(screen.getByTestId('schedule-done-toast')).toHaveCount(0)
  expect(await aliceScheduledIn(roomId)).toEqual([])
  if ((await screen.getByTestId('schedule-dialog').count()) > 0) {
    await screen.getByTestId('schedule-cancel').click()
  }
  await expect(screen.getByTestId('composer-input')).toHaveText(text)
})

test('an encrypted room shows « Schedule message » disabled, with the reason', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Schedule secret ${stamp}`
  const text = `secret ${stamp}`
  const roomId = await createRoom(name, `Seed ${stamp}`, [], {
    encrypted: true
  })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').click({ button: 'right' })
  const entry = screen.getByTestId('composer-schedule')

  await expect(entry).toBeVisible()
  await expect(entry).toHaveAttribute('aria-disabled', 'true')
  await expect(entry).toContainText('Not available in an encrypted room')
  await entry.click({ force: true })
  await expect(screen.getByTestId('schedule-dialog')).toHaveCount(0)
  expect(await aliceScheduledIn(roomId)).toEqual([])
  await browser.keyboard.press('Escape')
  await expect(screen.getByTestId('composer-input')).toHaveText(text)
})
