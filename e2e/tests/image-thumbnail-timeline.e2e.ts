// The timeline shows a large image from the thumbnail its event carries
// (D429), without asking the homeserver for the whole file; opening the image
// shows the whole file. The requests of the page are read from its resource
// timing (as media-cache.e2e.ts): an <img> of the media URL is listed there,
// the service worker only adds its token.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom, login } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// A JPEG of 1600x1200: its thumbnail is 800x600. Not the PNG: a PNG keeps
// its file in the timeline (its JPEG thumbnail has no transparency)
const LARGE_PHOTO = new URL('../fixtures/large-photo.jpg', import.meta.url)
  .pathname

/** The media ids of the last image of the room: its file and its thumbnail. */
async function lastImageMedia(
  roomId: string
): Promise<{ file: string; thumbnail: string } | null> {
  const token = await login('alice')
  const response = await fetch(
    `http://127.0.0.1:8008/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=10`,
    { headers: { authorization: `Bearer ${token}` } }
  )
  const { chunk } = (await response.json()) as {
    chunk: {
      content: {
        msgtype?: string
        url?: string
        info?: { thumbnail_url?: string }
      }
    }[]
  }
  const image = chunk.find(event => event.content.msgtype === 'm.image')
  const file = image?.content.url?.split('/').pop()
  const thumbnail = image?.content.info?.thumbnail_url?.split('/').pop()
  return file && thumbnail ? { file, thumbnail } : null
}

test(
  'a large image shows in the timeline from its thumbnail, and the viewer shows the whole file',
  { timeout: 180_000 },
  async fixtures => {
    const { screen, browser } = fixtures
    const name = `Timeline thumbnail ${String(Date.now())}`
    const roomId = await createRoom(name, 'Photos')
    await signIn(fixtures)
    await openRoom(fixtures, name)
    await screen.getByTestId('composer-file').setInputFiles(LARGE_PHOTO)
    await screen
      .getByTestId('attachment-dialog')
      .getByTestId('composer-send')
      .click()
    // Sent before the page goes: a reload would cut the upload short
    await expect(
      screen
        .getByTestId('message')
        .filter({ has: screen.getByTestId('image-preview') })
        .getByTestId('read-ticks')
    ).toHaveAttribute('aria-label', 'Sent', { timeout: 60_000 })
    await expect
      .poll(async () => (await lastImageMedia(roomId)) !== null, {
        timeout: 30_000
      })
      .toBe(true)
    const media = await lastImageMedia(roomId)
    if (!media) throw new Error('The image has no thumbnail')

    // A new page: the sender no longer holds the file it has just sent
    await browser.reload()
    await openRoom(fixtures, name)
    await expect
      .poll(() =>
        browser.evaluate(() => navigator.serviceWorker.controller !== null)
      )
      .toBe(true)
    const shownWidth = (): Promise<number> =>
      browser.evaluate(
        () =>
          document.querySelector<HTMLImageElement>(
            '[data-testid="image-preview"] img'
          )?.naturalWidth ?? 0
      )
    await expect.poll(shownWidth, { timeout: 30_000 }).toBeGreaterThan(0)

    // The picture drawn is the thumbnail (800x600), not the file (1600x1200)
    expect(await shownWidth()).toBeLessThanOrEqual(800)
    const requests = await browser.evaluate(() =>
      performance
        .getEntriesByType('resource')
        .map(entry => entry.name)
        .filter(url => url.includes('/_matrix/client/v1/media/'))
    )
    expect(requests.some(url => url.includes(media.thumbnail))).toBe(true)
    expect(requests.filter(url => url.includes(media.file))).toEqual([])

    // Opened, the whole file: never the thumbnail stretched. Its download
    // runs in the shared worker and is a blob in the page (D759), so no
    // request of the page says it: the size of the picture does
    await screen.getByTestId('image-preview').click()
    const viewer = screen.getByTestId('image-viewer')
    await expect(
      viewer.getByRole('img', { name: 'large-photo.jpg' })
    ).toBeVisible({ timeout: 30_000 })
    await expect
      .poll(
        () =>
          browser.evaluate(
            () =>
              document.querySelector<HTMLImageElement>(
                '[data-testid="image-viewer"] img'
              )?.naturalWidth ?? 0
          ),
        { timeout: 30_000 }
      )
      .toBe(1600)
    await screen.getByTestId('image-viewer-close').click()
  }
)
