import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user stops animated images from playing by themselves', async ({
  app,
  browser,
  screen
}) => {
  const name = `Autoplay ${String(Date.now())}`
  await createRoom(name, 'A GIF to come')
  await signIn({ app, browser, screen })

  const toggle = async (isOn: boolean): Promise<void> => {
    await screen.getByTestId('open-settings').click()
    await screen.getByTestId('open-appearance').click()
    const autoplay = screen.getByTestId('toggle-autoplay')
    await expect(autoplay).toBeVisible()
    if ((await autoplay.isChecked()) !== isOn) await autoplay.click()
    await expect(autoplay).toBeChecked({ checked: isOn })
    await screen.getByTestId('nav-chat').click()
    await openRoom({ screen }, name)
  }
  await toggle(true)

  const gif = new URL('../fixtures/pixel.gif', import.meta.url).pathname
  await screen.getByTestId('composer-file').setInputFiles(gif)
  await screen.getByTestId('composer-send').click()
  const image = screen.getByTestId('image-preview').getByRole('img')
  await expect(image).toBeVisible({ timeout: 30_000 })

  const typeOfImage = (): Promise<string> =>
    browser.evaluate(async () => {
      const src = document
        .querySelector('[data-testid="image-preview"] img')
        ?.getAttribute('src')
      return src ? (await (await fetch(src)).blob()).type : ''
    })
  await expect.poll(typeOfImage).toBe('image/gif')

  await toggle(false)
  await expect(image).toBeVisible({ timeout: 30_000 })
  await expect.poll(typeOfImage).toBe('image/png')
  await screen.getByTestId('image-preview').click()
  await expect(screen.getByRole('dialog')).toBeVisible()
  await browser.keyboard.press('Escape')
  await toggle(true)
})
