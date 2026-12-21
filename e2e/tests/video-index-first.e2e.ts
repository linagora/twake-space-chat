import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobReadsLastContent, createRoom, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const MOV = new URL('../fixtures/index-last.mov', import.meta.url).pathname

function boxOffsets(data: Uint8Array): Record<string, number> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const found: Record<string, number> = {}
  for (let at = 0; at + 8 <= data.length; at += view.getUint32(at)) {
    const type = String.fromCharCode(...data.subarray(at + 4, at + 8))
    found[type] ??= at
    if (view.getUint32(at) < 8) break
  }
  return found
}

async function downloadedBy(user: string, mxc: string): Promise<Uint8Array> {
  const token = await login(user)
  const response = await fetch(
    `http://127.0.0.1:8008/_matrix/client/v1/media/download/${mxc.replace('mxc://', '')}`,
    { headers: { authorization: `Bearer ${token}` } }
  )
  expect(response.ok).toBe(true)
  return new Uint8Array(await response.arrayBuffer())
}

test('a .mov whose index comes last plays and is stored with its index first', async ({
  app,
  browser,
  screen
}) => {
  const name = `Index first ${String(Date.now())}`
  const roomId = await createRoom(name, 'Screen recording')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)

  await screen.getByTestId('composer-file').setInputFiles(MOV)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('video-play')).toBeVisible({
    timeout: 30_000
  })
  await screen.getByTestId('video-play').click()
  await expect(screen.getByTestId('image-viewer')).toBeVisible({
    timeout: 30_000
  })
  await expect
    .poll(
      () =>
        browser.evaluate(
          () =>
            document.querySelector<HTMLVideoElement>(
              '[data-testid="image-viewer"] video'
            )?.videoWidth ?? 0
        ),
      { timeout: 30_000 }
    )
    .toBeGreaterThan(0)

  const content = await bobReadsLastContent(roomId)
  expect(content).toMatchObject({ msgtype: 'm.video' })
  const stored = boxOffsets(await downloadedBy('bob', content.url as string))
  expect(stored.moov).toBeDefined()
  expect(stored.moov).toBeLessThan(stored.mdat ?? -1)
})
