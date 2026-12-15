// An .ogg with a video track goes as a video message, not as audio (#1163).
// The fixture is VP8 in Ogg (ffmpeg here has no Theora encoder): replace it
// with a Theora one if the browser of the nightly run does not play it.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const OGG = new URL('../fixtures/video.ogg', import.meta.url).pathname

test('an .ogg with a video track is sent as a video message', async ({
  app,
  browser,
  screen
}) => {
  const name = `Ogg video ${String(Date.now())}`
  const roomId = await createRoom(name, 'Here is the clip')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-file').setInputFiles(OGG)
  await screen.getByTestId('composer-send').click()

  await expect(
    screen.getByTestId('video-preview').getByTestId('video-play')
  ).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 15_000 })
    .toMatchObject({
      msgtype: 'm.video',
      body: 'video.ogg',
      info: { mimetype: 'video/ogg' }
    })
})
