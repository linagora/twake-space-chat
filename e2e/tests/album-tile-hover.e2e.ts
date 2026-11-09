// The hover of a tile of an album (Bob, 2026-11-09): its quick reactions ran
// out of the bubble and off the timeline from the left tile, and its Reply /
// « … » pill was drawn as an ellipse. The row stays within the album: from a
// tile of the left column it lines up with the left edge of the tile, from
// one of the right column with its right edge. The pill has round ends.
import { readFileSync } from 'node:fs'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom, login } from './rooms'

type Fixtures = Parameters<Parameters<typeof test>[2]>[0]

const HOMESERVER = 'http://127.0.0.1:8008'
const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname

let sent = 0

/** Bob sends two pictures, one right after the other: an album of someone
 * else, drawn on the left. */
async function bobSendsTwoPictures(roomId: string): Promise<void> {
  const bob = await login('bob')
  for (const name of ['a1.png', 'a2.png']) {
    const upload = await fetch(`${HOMESERVER}/_matrix/media/v3/upload`, {
      method: 'POST',
      headers: { authorization: `Bearer ${bob}`, 'content-type': 'image/png' },
      body: readFileSync(PHOTO)
    })
    if (!upload.ok) throw new Error(`upload ${String(upload.status)}`)
    const { content_uri } = (await upload.json()) as { content_uri: string }
    sent += 1
    const send = await fetch(
      `${HOMESERVER}/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/send/m.room.message/album${String(Date.now())}${String(sent)}`,
      {
        method: 'PUT',
        headers: {
          authorization: `Bearer ${bob}`,
          'content-type': 'application/json'
        },
        body: JSON.stringify({
          msgtype: 'm.image',
          body: name,
          url: content_uri,
          info: { mimetype: 'image/png', w: 64, h: 48, size: 1000 }
        })
      }
    )
    if (!send.ok) throw new Error(`send ${String(send.status)}`)
  }
}

/** Two boxes that share some area. */
function overlap(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number }
): boolean {
  return (
    a.x < b.x + b.width &&
    b.x < a.x + a.width &&
    a.y < b.y + b.height &&
    b.y < a.y + a.height
  )
}

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('the quick reactions of an album tile stay within the album, its pill has round ends', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Album hover ${String(Date.now())}`
  await createRoom(name, 'Two pictures')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  await screen.getByTestId('composer-file').setInputFiles([photo, photo])
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
  const album = screen.getByTestId('image-album')
  const tiles = album.getByTestId('album-tile')
  await expect(tiles).toHaveCount(2, { timeout: 30_000 })

  // The album: from the left edge of its left tile to the right edge of its
  // right one
  const left = (await tiles.nth(0).boundingBox())!
  const right = (await tiles.nth(1).boundingBox())!
  const albumStart = left.x
  const albumEnd = right.x + right.width
  // The row stands a few pixels in from the edge it lines up with
  const inset = 12

  for (const [index, tile, side] of [
    [0, left, 'left'],
    [1, right, 'right']
  ] as const) {
    await tiles.nth(index).hover()
    const row = tiles.nth(index).getByTestId('message-hover-reactions')
    await expect(row).toBeVisible()
    const box = (await row.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(albumStart - 1)
    expect(box.x + box.width).toBeLessThanOrEqual(albumEnd + 1)
    if (side === 'left') {
      expect(Math.abs(box.x - tile.x)).toBeLessThanOrEqual(inset)
    } else {
      expect(
        Math.abs(box.x + box.width - (tile.x + tile.width))
      ).toBeLessThanOrEqual(inset)
    }
  }

  // The pill of Reply and « … »: the box drawn behind the two buttons, its
  // corners round to half its height (a percentage would draw an ellipse)
  await tiles.nth(0).hover()
  const pill = await browser.evaluate(() => {
    const tile = document.querySelector('[data-testid="album-tile"]')
    let box = tile?.querySelector('[data-testid="message-more"]')?.parentElement
    while (
      box &&
      box !== tile &&
      getComputedStyle(box).backgroundColor === 'rgba(0, 0, 0, 0)'
    ) {
      box = box.parentElement
    }
    if (!box || box === tile) return null
    const rect = box.getBoundingClientRect()
    return {
      radius: getComputedStyle(box).borderTopLeftRadius,
      width: rect.width,
      height: rect.height
    }
  })
  expect(pill).not.toBeNull()
  expect(pill!.width).toBeGreaterThan(pill!.height)
  expect(pill!.radius).toMatch(/px$/)
  expect(parseFloat(pill!.radius)).toBeGreaterThanOrEqual(pill!.height / 2 - 1)
})

// Found in a real browser after D622 (2026-11-09): the row of the right tile,
// invisible but spread over the left one, caught the click meant for the row
// of the left tile, and sent another reaction to the other image.
test('a reaction of the hover row of a tile goes to the image of that tile', async fixtures => {
  const { screen } = fixtures
  const name = `Album react ${String(Date.now())}`
  const roomId = await createRoom(name, 'Two pictures')
  await bobSendsTwoPictures(roomId)
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const tiles = screen.getByTestId('image-album').getByTestId('album-tile')
  await expect(tiles).toHaveCount(2, { timeout: 30_000 })

  await tiles.nth(0).hover()
  const row = tiles.nth(0).getByTestId('message-hover-reactions')
  await expect(row).toBeVisible()
  // The fifth of the row, past the middle of the left tile: over the right
  // one, where the hidden row of the right tile lies
  await row.getByRole('button', { name: 'React with 😮' }).click()

  await expect(tiles.nth(0).getByTestId('reaction')).toHaveCount(1, {
    timeout: 15_000
  })
  await expect(tiles.nth(0).getByTestId('reaction')).toContainText('😮')
  await expect(tiles.nth(1).getByTestId('reaction')).toHaveCount(0)
})

// The name of the image (« Open a1.png ») opened over the row and hid three
// of its reactions.
test('the name of an image of an album never covers the hover row of its tile', async fixtures => {
  const { screen } = fixtures
  const name = `Album tooltip ${String(Date.now())}`
  const roomId = await createRoom(name, 'Two pictures')
  await bobSendsTwoPictures(roomId)
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const tiles = screen.getByTestId('image-album').getByTestId('album-tile')
  await expect(tiles).toHaveCount(2, { timeout: 30_000 })

  for (const index of [0, 1]) {
    await tiles.nth(index).getByTestId('image-preview').hover()
    const row = tiles.nth(index).getByTestId('message-hover-reactions')
    await expect(row).toBeVisible()
    const tooltip = screen.getByRole('tooltip')
    await expect(tooltip).toBeVisible({ timeout: 5_000 })
    await expect(tooltip).toContainText(`Open a${String(index + 1)}.png`)
    const tip = (await tooltip.boundingBox())!
    const box = (await row.boundingBox())!
    expect(overlap(tip, box)).toBe(false)
    // Away, so that the next tooltip is the one of the next image
    await screen.getByTestId('composer-input').hover()
    await expect(tooltip).toHaveCount(0)
  }
})

// At 390 px, the album of someone else kept its two columns of 158 px and ran
// 14 px out of its bubble.
test('on a phone, an album of someone else stays inside its bubble, two square images', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Album phone ${String(Date.now())}`
  const roomId = await createRoom(name, 'Two pictures')
  await bobSendsTwoPictures(roomId)
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const album = screen.getByTestId('image-album')
  const tiles = album.getByTestId('album-tile')
  await expect(tiles).toHaveCount(2, { timeout: 30_000 })

  await browser.setViewport({ width: 390, height: 844 })
  await expect(tiles.nth(1)).toBeVisible()
  const bubble = (await album.getByTestId('message-bubble').boundingBox())!
  const left = (await tiles.nth(0).getByTestId('image-preview').boundingBox())!
  const right = (await tiles.nth(1).getByTestId('image-preview').boundingBox())!

  expect(left.x).toBeGreaterThanOrEqual(bubble.x - 1)
  expect(right.x + right.width).toBeLessThanOrEqual(bubble.x + bubble.width + 1)
  // Two equal columns, square images, 158 px at most
  expect(Math.abs(left.width - right.width)).toBeLessThanOrEqual(1)
  for (const image of [left, right]) {
    expect(Math.abs(image.width - image.height)).toBeLessThanOrEqual(1)
    expect(image.width).toBeLessThanOrEqual(158 + 1)
  }
  // Nothing scrolls sideways
  const scrolls = await browser.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  )
  expect(scrolls).toBe(false)

  await browser.setViewport({ width: 1280, height: 720 })
})

/** How opaque the hover row of each tile is drawn, its boxes up to the
 * tile included: 0 when hidden. */
function rowOpacities(browser: Fixtures['browser']): Promise<number[]> {
  return browser.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid="album-tile"]')).map(
      tile => {
        let opacity = 1
        let box = tile.querySelector('[data-testid="message-hover-reactions"]')
        while (box && box !== tile.parentElement) {
          opacity *= Number(getComputedStyle(box).opacity)
          box = box.parentElement
        }
        return opacity
      }
    )
  )
}

// After a reaction clicked on one tile, the clicked button kept the focus and
// the row of that tile stayed shown, over the next tile: the next click there
// would go to the first image again.
test('after a reaction on one tile, the next tile hovered reacts to its own image', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Album two reactions ${String(Date.now())}`
  const roomId = await createRoom(name, 'Two pictures')
  await bobSendsTwoPictures(roomId)
  await signIn(fixtures)
  await openRoom(fixtures, name)

  const tiles = screen.getByTestId('image-album').getByTestId('album-tile')
  await expect(tiles).toHaveCount(2, { timeout: 30_000 })

  await tiles.nth(0).hover()
  await tiles
    .nth(0)
    .getByTestId('message-hover-reactions')
    .getByRole('button', { name: 'React with 😮' })
    .click()
  await expect(tiles.nth(0).getByTestId('reaction')).toHaveCount(1, {
    timeout: 15_000
  })

  await tiles.nth(1).hover()
  // The pointer left the first tile: its row is no longer drawn
  await expect
    .poll(async () => (await rowOpacities(browser))[0], { timeout: 5_000 })
    .toBe(0)
  const row = tiles.nth(1).getByTestId('message-hover-reactions')
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: 'React with 👍' }).click()

  await expect(tiles.nth(1).getByTestId('reaction')).toHaveCount(1, {
    timeout: 15_000
  })
  await expect(tiles.nth(1).getByTestId('reaction')).toContainText('👍')
  // The first image keeps its one reaction, never the 👍
  await expect(tiles.nth(0).getByTestId('reaction')).toHaveCount(1)
  await expect(tiles.nth(0).getByTestId('reaction')).toContainText('😮')
})
