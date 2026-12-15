// An audio file that is not a voice message gets a player: play, seek, time,
// speed, download; one sound at a time (DECISION.md audio player).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const TONE = new URL('../fixtures/tone.wav', import.meta.url).pathname

test('an audio file is played in the timeline, with its speed and download', async ({
  app,
  browser,
  screen
}) => {
  const name = `Audio ${String(Date.now())}`
  const roomId = await createRoom(name, 'Listen to this')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-file').setInputFiles(TONE)
  await screen.getByTestId('composer-send').click()

  const player = screen.getByTestId('audio-player')
  await expect(player).toHaveCount(1, { timeout: 30_000 })
  await expect(screen.getByTestId('voice-message')).toHaveCount(0)
  await expect(player.getByRole('slider')).toHaveCount(1)
  await expect(player.getByTestId('audio-download')).toBeVisible()

  await expect(player.getByTestId('audio-play')).toBeEnabled()
  await player.getByTestId('audio-play').click()
  await expect(player.getByTestId('audio-play')).toHaveAttribute(
    'aria-label',
    'Pause'
  )

  await expect(player.getByTestId('audio-speed')).toContainText('1×')
  await player.getByTestId('audio-speed').click()
  await expect(player.getByTestId('audio-speed')).toContainText('1.5×')

  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 15_000 })
    .toMatchObject({ msgtype: 'm.audio', body: 'tone.wav' })
})

// Sentry 407: a file named like a sound whose bytes are no sound. The browser
// cannot play it: a toast says so, and the button is « Play » again.
const NOT_AUDIO = new URL('../fixtures/not-audio.wav', import.meta.url).pathname

test('an audio file the browser cannot play says so in a toast', async ({
  app,
  browser,
  screen
}) => {
  const name = `Unplayable ${String(Date.now())}`
  await createRoom(name, 'Listen to this')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-file').setInputFiles(NOT_AUDIO)
  await screen.getByTestId('composer-send').click()

  const player = screen.getByTestId('audio-player')
  await expect(player).toHaveCount(1, { timeout: 30_000 })
  await expect(player.getByTestId('audio-play')).toBeEnabled()
  await player.getByTestId('audio-play').click()

  await expect(
    screen.getByText('This audio cannot be played here', { exact: false })
  ).toBeVisible({ timeout: 15_000 })
  await expect(player.getByTestId('audio-play')).toHaveAttribute(
    'aria-label',
    'Play not-audio.wav'
  )
})
