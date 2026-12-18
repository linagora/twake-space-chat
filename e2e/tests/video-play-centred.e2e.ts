import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const WIDE_CLIP = new URL('../fixtures/wide-clip.mp4', import.meta.url).pathname

test('the play button of a very wide video sits at the centre of its preview', async ({
  app,
  browser,
  screen
}) => {
  const name = `Wide video ${String(Date.now())}`
  await createRoom(name, 'Wide clip')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen.getByTestId('composer-file').setInputFiles(WIDE_CLIP)
  await screen.getByTestId('composer-send').click()
  const play = screen.getByTestId('video-play')
  await expect(play).toBeVisible({ timeout: 30_000 })

  const preview = (await screen.getByTestId('video-preview').boundingBox())!
  const frame = (await screen.getByTestId('video-unloaded').boundingBox())!
  const button = (await play.boundingBox())!

  expect(frame.width).toBeLessThanOrEqual(preview.width + 1)
  expect(
    Math.abs(button.x + button.width / 2 - (preview.x + preview.width / 2))
  ).toBeLessThanOrEqual(1)
  expect(
    Math.abs(button.y + button.height / 2 - (preview.y + preview.height / 2))
  ).toBeLessThanOrEqual(1)
})
