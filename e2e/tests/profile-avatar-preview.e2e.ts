import { readFileSync } from 'node:fs'

import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn } from './flows'
import { createRoom, login, putRoomState } from './rooms'

const HOMESERVER = 'http://127.0.0.1:8008'
const PHOTO = new URL('../fixtures/large-photo.jpg', import.meta.url)

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a room avatar opens above its info without shifting the panel', async fixtures => {
  const { browser, screen } = fixtures
  const name = `Avatar preview ${String(Date.now())}`
  const roomId = await createRoom(name, 'A room with a picture')
  const token = await login('alice')
  const headers = { authorization: `Bearer ${token}` }
  const upload = await fetch(`${HOMESERVER}/_matrix/media/v3/upload`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'image/jpeg' },
    body: readFileSync(PHOTO)
  })
  expect(upload.ok).toBe(true)
  const { content_uri: photo } = (await upload.json()) as {
    content_uri: string
  }
  await putRoomState(token, roomId, 'm.room.avatar', '', { url: photo })

  await signIn(fixtures)
  await openRoom(fixtures, name)
  await showRoomInfo(fixtures)
  const panel = screen.getByTestId('info-panel')
  const avatar = panel.getByTestId('info-photo')
  const heading = panel.getByRole('heading', { level: 2, name })
  const viewer = screen.getByTestId('avatar-preview')
  await expect(avatar).toBeVisible()
  const layout = await heading.boundingBox()

  await avatar.click()
  await expect(viewer.getByRole('img', { name })).toBeVisible()
  await expect
    .poll(() =>
      browser.evaluate(() => {
        const image = document.querySelector<HTMLImageElement>(
          '[data-testid="avatar-preview"] img'
        )
        if (!image?.naturalWidth) return false
        const { x, y, width, height } = image.getBoundingClientRect()
        return (
          Math.abs(width / height - 4 / 3) < 0.01 &&
          Math.abs(x + width / 2 - innerWidth / 2) < 1 &&
          Math.abs(y + height / 2 - innerHeight / 2) < 1 &&
          width <= innerWidth * 0.9 + 1 &&
          height <= innerHeight * 0.85 + 1
        )
      })
    )
    .toBe(true)
  // The dialog hides the panel from the accessibility tree while open.
  const roomName = panel.getByText(name, { exact: true })
  expect(await roomName.boundingBox()).toEqual(layout)
  await expectNoAxeViolations(browser)

  await browser.keyboard.press('Tab')
  await expect(viewer.getByTestId('avatar-preview-close')).toBeFocused()
  await browser.keyboard.press('Shift+Tab')
  await expect(viewer.getByTestId('avatar-preview-close')).toBeFocused()
  await browser.keyboard.press('Escape')
  await expect(viewer).toHaveCount(0)
  await expect(avatar).toBeFocused()
  await avatar.click()
  await expect(viewer).toBeVisible()
  await browser.mouse.click(1, 1)
  await expect(viewer).toHaveCount(0)
  await avatar.click()
  await viewer.getByTestId('avatar-preview-close').click()
  await expect(viewer).toHaveCount(0)
  expect(await heading.boundingBox()).toEqual(layout)
})
