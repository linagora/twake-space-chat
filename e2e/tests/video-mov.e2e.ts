// A screen recording (.mov) goes as m.video and plays in the timeline, with
// its caption, not as a file chip (DECISION.md, .mov as a video).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const MOV = new URL('../fixtures/screen-recording.mov', import.meta.url)
  .pathname

test('a .mov with a caption is sent as a video and shown in the player', async fixtures => {
  const { screen } = fixtures
  const name = `Mov ${String(Date.now())}`
  const roomId = await createRoom(name, 'Show me the recording')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  await screen.getByTestId('composer-file').setInputFiles(MOV)
  // The dialog shows a frame of it before it goes
  const frame = screen
    .getByTestId('attachment-dialog')
    .getByTestId('attachment-video')
  await expect(frame).toBeVisible()
  await expect
    .poll(() => frame.evaluate(video => (video as HTMLVideoElement).videoWidth))
    .toBeGreaterThan(0)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()

  await expect(
    screen.getByTestId('video-preview').getByLabel('Video screen-recording.mov')
  ).toBeVisible({ timeout: 30_000 })

  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 15_000 })
    .toMatchObject({
      msgtype: 'm.video',
      body: 'screen-recording.mov',
      info: { mimetype: 'video/quicktime' }
    })
})
