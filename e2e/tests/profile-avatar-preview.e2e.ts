import { readFileSync } from 'node:fs'

import { test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { signIn } from './flows'
import { login } from './rooms'

const HOMESERVER = 'http://127.0.0.1:8008'
const PHOTO = new URL('../fixtures/large-photo.jpg', import.meta.url)

test('the profile avatar opens the original above the page and leaves its layout in place', async fixtures => {
  const { browser, screen } = fixtures
  const token = await login('dana')
  const headers = { authorization: `Bearer ${token}` }
  const profileUrl = `${HOMESERVER}/_matrix/client/v3/profile/${encodeURIComponent('@dana:localhost')}/avatar_url`
  const previous = await fetch(profileUrl, { headers })
  expect(previous.ok).toBe(true)
  const { avatar_url: original } = (await previous.json()) as {
    avatar_url?: string
  }
  const setAvatar = async (avatarUrl: string): Promise<void> => {
    const response = await fetch(profileUrl, {
      method: 'PUT',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ avatar_url: avatarUrl })
    })
    expect(response.ok).toBe(true)
  }
  const upload = await fetch(`${HOMESERVER}/_matrix/media/v3/upload`, {
    method: 'POST',
    headers: { ...headers, 'content-type': 'image/jpeg' },
    body: readFileSync(PHOTO)
  })
  expect(upload.ok).toBe(true)
  const { content_uri: photo } = (await upload.json()) as {
    content_uri: string
  }
  await setAvatar(photo)
  try {
    await signIn(fixtures, 'dana')
    await screen.getByTestId('open-settings').click()
    const profile = screen.getByTestId('profile-settings')
    const avatar = profile.getByTestId('info-photo')
    const viewer = screen.getByTestId('image-viewer')
    await expect(avatar).toBeVisible()
    await expect(profile.getByTestId('profile-edit-own')).toBeVisible()
    const layout = await profile.boundingBox()
    await avatar.click()
    await expect(viewer).toBeVisible()
    await expect
      .poll(() =>
        browser.evaluate(() => {
          const overlay = document.querySelector('[data-testid="image-viewer"]')
          const image = overlay?.querySelector('img')
          if (!image?.naturalWidth) return false
          const { x, y, width, height } = image.getBoundingClientRect()
          return (
            image.naturalWidth === 1600 &&
            image.naturalHeight === 1200 &&
            Math.abs(width / height - 4 / 3) < 0.01 &&
            Math.abs(x + width / 2 - innerWidth / 2) < 1 &&
            Math.abs(y + height / 2 - innerHeight / 2) < 1 &&
            width <= innerWidth * 0.9 + 1 &&
            height <= innerHeight * 0.85 + 1 &&
            getComputedStyle(document.body).overflow === 'hidden'
          )
        })
      )
      .toBe(true)
    expect(await profile.boundingBox()).toEqual(layout)

    await browser.keyboard.press('Escape')
    await expect(viewer).toHaveCount(0)
    await avatar.click()
    await browser.mouse.click(1, 1)
    await expect(viewer).toHaveCount(0)
    await avatar.click()
    await viewer.getByTestId('image-viewer-close').click()
    await expect(viewer).toHaveCount(0)
    expect(await profile.boundingBox()).toEqual(layout)
  } finally {
    await setAvatar(original ?? '')
  }
})
