// The screen before a call (option B, the pre-join of Google Meet, need of
// 2026-11-16): the room name as its title, the microphone and camera switches
// that are the choice of the join (microphone on, camera off by default), a camera preview that never outlives the
// screen, « Cancel ». Chromium of the test stack has a fake camera. Written
// for the nightly run (D616), not run.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, startCall } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the screen before a call: room name, microphone on and camera off, preview lives and dies with the screen, cancel leaves', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Precall ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await startCall(fixtures)
  const dialog = screen.getByTestId('pre-call-dialog')
  await expect(dialog.getByText(name, { exact: true })).toBeVisible()
  await expect(screen.getByTestId('join-call')).toHaveText('Start a call')
  await expect(
    dialog.getByRole('button', { name: 'Microphone', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(
    dialog.getByRole('button', { name: 'Camera', exact: true })
  ).toHaveAttribute('aria-pressed', 'false')

  // The camera lights up when the user asks, and the preview shows it
  await dialog.getByRole('button', { name: 'Camera', exact: true }).click()
  await expect
    .poll(() =>
      browser.evaluate(() => {
        const video = document.querySelector<HTMLVideoElement>(
          '[data-testid="pre-call-dialog"] video'
        )
        const tracks = (video?.srcObject as MediaStream | null)?.getTracks()
        ;(
          window as unknown as { previewTracks: MediaStreamTrack[] }
        ).previewTracks = tracks ?? []
        return (tracks ?? []).some(track => track.readyState === 'live')
      })
    )
    .toBe(true)
  await expectNoAxeViolations(browser)

  // « Cancel » leaves, and no light stays on
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog).toHaveCount(0)
  expect(
    await browser.evaluate(() =>
      (
        window as unknown as { previewTracks: MediaStreamTrack[] }
      ).previewTracks.every(track => track.readyState === 'ended')
    )
  ).toBe(true)
})

test('the camera switched on in the screen before the call is the one of the call, and the preview is out once in it', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Precall join ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await startCall(fixtures)
  const dialog = screen.getByTestId('pre-call-dialog')
  await dialog.getByRole('button', { name: 'Camera', exact: true }).click()
  await expect(
    dialog.getByRole('button', { name: 'Camera', exact: true })
  ).toHaveAttribute('aria-pressed', 'true')
  await screen.getByTestId('join-call').click()

  await expect(screen.getByTestId('call-tile')).toHaveCount(1, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('call-camera')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(screen.getByTestId('pre-call-dialog')).toHaveCount(0)
  await expectNoAxeViolations(browser)
})

test('a microphone the browser refuses does not stop the call: it is joined listen-only and a toast says it', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Precall refused ${String(Date.now())}`
  await createRoom(name, 'Hello')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await startCall(fixtures)

  await browser.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Denied', 'NotAllowedError'))
  })
  await screen.getByTestId('join-call').click()

  await expect(screen.getByTestId('call-tile')).toHaveCount(1, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('pre-call-dialog')).toHaveCount(0)
  await expect(
    screen.getByText(
      'The microphone or the camera could not be opened. Check the permissions of the browser.'
    )
  ).toBeVisible()
  await expect(screen.getByTestId('call-microphone')).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  await expectNoAxeViolations(browser)
})
