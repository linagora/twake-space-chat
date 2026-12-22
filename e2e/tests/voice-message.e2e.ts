import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { type Fixtures, openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const pause = (ms: number): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, ms))

const paintedPixels = (browser: Fixtures['browser']): Promise<number> =>
  browser.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(
      '[data-testid="voice-waveform"]'
    )
    const context = canvas?.getContext('2d')
    if (!canvas || !context || canvas.width === 0 || canvas.height === 0) {
      return 0
    }
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    return data.filter((value, at) => at % 4 === 3 && value > 0).length
  })

test('a user records a voice message, sends it, and plays it', async ({
  app,
  browser,
  screen
}) => {
  const name = `Voice ${String(Date.now())}`
  const roomId = await createRoom(name, 'Say it out loud')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await expect(screen.getByTestId('composer-send')).toHaveCount(0)
  await screen.getByTestId('composer-input').fill('typed')
  await expect(screen.getByTestId('composer-voice')).toHaveCount(0)
  await expect(screen.getByTestId('composer-send')).toHaveCount(1)
  await screen.getByTestId('composer-input').fill('')
  await expect(screen.getByTestId('composer-voice')).toHaveCount(1)

  await screen.getByTestId('composer-voice').click()
  await expect(screen.getByTestId('voice-recorder')).toHaveCount(1)
  await screen.getByTestId('voice-cancel').click()
  await expect(screen.getByTestId('voice-recorder')).toHaveCount(0)
  await expect(screen.getByTestId('voice-message')).toHaveCount(0)

  await screen.getByTestId('composer-voice').click()
  await pause(2000)
  await expect(screen.getByTestId('voice-elapsed')).toContainText('0:0')
  await expect(screen.getByTestId('voice-waveform')).toBeVisible()
  await expect(screen.getByTestId('voice-halo')).toHaveCount(1)
  await expect(screen.getByTestId('voice-halo')).toHaveAttribute(
    'aria-hidden',
    'true'
  )
  expect(await paintedPixels(browser)).toBeGreaterThan(0)
  await expect(screen.getByTestId('voice-cancel')).toContainText('Cancel')
  await expect(screen.getByTestId('voice-send').locator('svg')).toHaveAttribute(
    'width',
    '24'
  )
  await expect(screen.getByTestId('voice-send')).toHaveAttribute(
    'aria-label',
    'Send'
  )
  await screen.getByTestId('voice-send').click()

  await expect(screen.getByTestId('message-sending')).toHaveCount(0)
  const voice = screen.getByTestId('voice-message')
  await expect(voice).toHaveCount(1)
  await expect(voice.getByRole('slider')).toHaveCount(1)
  await voice.getByTestId('voice-play').click()
  await expect(voice.getByTestId('voice-play')).toHaveAttribute(
    'aria-label',
    'Pause'
  )

  const content = await bobReadsLastContent(roomId)
  expect(content.msgtype).toBe('m.audio')
  expect(content['org.matrix.msc3245.voice']).toEqual({})
  const audio = content['org.matrix.msc1767.audio'] as {
    duration: number
    waveform: unknown[]
  }
  expect(audio.duration).toBeGreaterThan(1000)
  expect(Array.isArray(audio.waveform)).toBe(true)

  const row = screen.getByTestId('room-row').filter({ hasText: name })
  await expect(row.getByTestId('room-preview')).toHaveText('Voice message')
})

test('a voice message goes up encrypted in an encrypted room, and plays', async ({
  app,
  browser,
  screen
}) => {
  const name = `Voice secret ${String(Date.now())}`
  const roomId = await createRoom(name, 'Whisper it', [], { encrypted: true })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-voice').click()
  await pause(1500)
  await screen.getByTestId('voice-send').click()

  const voice = screen.getByTestId('voice-message')
  await expect(voice).toHaveCount(1)
  await expect(screen.getByTestId('message-sending')).toHaveCount(0)
  const content = await bobReadsLastContent(roomId)
  expect(content).toHaveProperty('ciphertext')
  await voice.getByTestId('voice-play').click()
  await expect(voice.getByTestId('voice-play')).toHaveAttribute(
    'aria-label',
    'Pause'
  )
})

test('a missing microphone is not told as a refused one', async ({
  app,
  browser,
  screen
}) => {
  const name = `Voice no mic ${String(Date.now())}`
  await createRoom(name, 'Nothing to record with')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  const failWith = (reason: string): Promise<boolean> =>
    browser.evaluate(error => {
      navigator.mediaDevices.getUserMedia = () =>
        Promise.reject(new DOMException('No device', error))
      return true
    }, reason)
  const alert = screen.getByRole('alert').filter({ hasText: 'microphone' })

  await failWith('NotFoundError')
  await screen.getByTestId('composer-voice').click()
  await expect(alert).toHaveText(
    'Connect a microphone to record a voice message.'
  )
  await expect(screen.getByTestId('voice-recorder')).toHaveCount(0)

  await failWith('NotAllowedError')
  await screen.getByTestId('composer-voice').click()
  await expect(alert).toHaveText(/The microphone was refused/)
})
