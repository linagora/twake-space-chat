// Autoplay of animated images (DECISION.md D227): on by default, a GIF plays
// as sent; with the setting off the timeline shows its first frame alone (a
// PNG drawn from it) and the viewer still opens the GIF.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a user stops animated images from playing by themselves', async fixtures => {
  const { screen, browser } = fixtures
  const name = `Autoplay ${String(Date.now())}`
  await createRoom(name, 'A GIF to come')
  await signIn(fixtures)

  const toggle = async (isOn: boolean): Promise<void> => {
    await screen.getByTestId('open-settings').click()
    await screen.getByTestId('open-appearance').click()
    const autoplay = screen.getByTestId('toggle-autoplay')
    await expect(autoplay).toBeVisible()
    if ((await autoplay.isChecked()) !== isOn) await autoplay.click()
    await expect(autoplay).toBeChecked({ checked: isOn })
    await screen.getByTestId('nav-chat').click()
    await openRoom(fixtures, name)
  }
  // Another run may have left it off: start from on
  await toggle(true)

  const gif = new URL('../fixtures/pixel.gif', import.meta.url).pathname
  await screen.getByTestId('composer-file').setInputFiles(gif)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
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
  // Back to the default for the tests that follow
  await browser.keyboard.press('Escape')
  await toggle(true)
})
