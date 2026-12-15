// Numbers that change in place keep their width (Emil skills audit, report
// C, asked by Clément, 2026-11-09, D632): the timers of a voice recording
// and of the players tick each second, a count grows by one, the times of
// the room list line up at its right edge. Each is drawn in tabular figures,
// as the badge of twake-mui already is, so nothing beside it moves.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { cssOf, type Fixtures, openRoom, signIn } from './flows'
import { bobReacts, bobSays, createRoom, createRoomAlone } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const TONE = new URL('../fixtures/tone.wav', import.meta.url).pathname

const pause = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms))

/** The figures of the first element of `testId`: « tabular-nums » or not. */
const figuresOf = (fixtures: Fixtures, testId: string): Promise<string> =>
  cssOf(fixtures, `[data-testid="${testId}"]`, 'font-variant-numeric')

test('the unread count and the times of the room list keep their width', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  // bob writes first: unread for alice, its row shows the count
  await createRoom(`Tabular unread ${stamp}`, 'Hello')
  // alice wrote last: read, its row shows the time
  await createRoomAlone(`Tabular time ${stamp}`, 'Mine')
  await signIn({ app, browser, screen })

  const unread = screen
    .getByTestId('room-row')
    .filter({ hasText: `Tabular unread ${stamp}` })
  await expect(unread.getByTestId('unread-badge')).toBeVisible({
    timeout: 30_000
  })
  const read = screen
    .getByTestId('room-row')
    .filter({ hasText: `Tabular time ${stamp}` })
  await expect(read.getByTestId('room-time')).toBeVisible()

  expect(await figuresOf({ app, browser, screen }, 'unread-badge')).toContain(
    'tabular-nums'
  )
  expect(await figuresOf({ app, browser, screen }, 'room-time')).toContain(
    'tabular-nums'
  )
})

test('the count of a reaction keeps its width as it grows', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const name = `Tabular reaction ${stamp}`
  const roomId = await createRoom(name, 'React to the next one')
  const eventId = await bobSays(roomId, `Count me ${stamp}`)
  await bobReacts(roomId, eventId, '👍')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByTestId('reaction').first()).toBeVisible({
    timeout: 30_000
  })
  expect(await figuresOf({ app, browser, screen }, 'reaction')).toContain(
    'tabular-nums'
  )
})

test('the time of a recording, of a voice message and of an audio file keeps its width', async ({
  app,
  browser,
  screen
}) => {
  const name = `Tabular timers ${String(Date.now())}`
  await createRoom(name, 'Say it and play it')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  // While recording, with the fake microphone of fake-media.js
  await screen.getByTestId('composer-voice').click()
  await pause(1500)
  await expect(screen.getByTestId('voice-elapsed')).toContainText('0:0')
  expect(await figuresOf({ app, browser, screen }, 'voice-elapsed')).toContain(
    'tabular-nums'
  )
  await screen.getByTestId('voice-send').click()

  // The voice message in the timeline
  await expect(screen.getByTestId('voice-time')).toBeVisible({
    timeout: 30_000
  })
  expect(await figuresOf({ app, browser, screen }, 'voice-time')).toContain(
    'tabular-nums'
  )

  // An audio file that is no voice message
  await screen.getByTestId('composer-file').setInputFiles(TONE)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
  await expect(screen.getByTestId('audio-time')).toBeVisible({
    timeout: 30_000
  })
  expect(await figuresOf({ app, browser, screen }, 'audio-time')).toContain(
    'tabular-nums'
  )
})
