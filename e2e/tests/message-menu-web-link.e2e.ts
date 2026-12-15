// The menu of a message (right click or « … »), Clément, 2026-12-09: a message
// whose text holds a web link offers « Copy link », which copies that URL and
// says « Link copied »; the item that copies the link to the message is
// « Copy message link ». Two links: « Copy link » opens a row per URL. Twake
// Drive is not in the stack: « Download » of an image stays one plain item.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('a right click on a message with a web link offers « Copy link », which copies the URL', async ({
  app,
  browser,
  screen
}) => {
  const name = `Web link ${String(Date.now())}`
  await createRoom(name, 'read https://example.com/one please')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  // The browser of the test reads back what the page wrote
  await browser.evaluate(() => {
    const written: string[] = []
    Object.defineProperty(window, '__copied', { value: written })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string) => {
          written.push(text)
          return Promise.resolve()
        }
      }
    })
  })

  // The runner has no right click: the event it would send
  const rightClick = (): Promise<boolean> =>
    browser.evaluate(() => {
      const element = [
        ...document.querySelectorAll('[data-testid="message-bubble"]')
      ].at(-1)
      if (!element) throw new Error('no message')
      return !element.dispatchEvent(
        new MouseEvent('contextmenu', { bubbles: true, cancelable: true })
      )
    })
  expect(await rightClick()).toBe(true)

  // Two items, two labels
  await expect(screen.getByTestId('message-copy-link')).toContainText(
    'Copy message link'
  )
  const item = screen.getByTestId('message-copy-web-link')
  await expect(item).toContainText('Copy link')
  await item.click()

  await expect(screen.getByText('Link copied')).toBeVisible()
  expect(
    await browser.evaluate(
      () => (window as never as { __copied: string[] }).__copied
    )
  ).toEqual(['https://example.com/one'])
  await expectNoAxeViolations(browser)
})

test('« Download » of an image is one plain item without Twake Drive', async ({
  app,
  browser,
  screen
}) => {
  const name = `No Drive ${String(Date.now())}`
  await createRoom(name, 'a picture follows')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/photo.png', import.meta.url).pathname)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('image-preview')).toBeVisible({
    timeout: 30_000
  })
  const photo = screen.getByTestId('message').last()
  await photo.getByTestId('message-hover').hover()
  await photo.getByTestId('message-more').click()

  const download = screen.getByTestId('message-download')
  await expect(download).toBeVisible()
  await download.hover()
  await expect(screen.getByTestId('message-download-drive')).toHaveCount(0)
  await expect(screen.getByTestId('message-download-device')).toHaveCount(0)
})

test('the rows of « Download » with Twake Drive each show an icon', async ({
  app,
  browser,
  screen
}) => {
  // Twake Drive is not in the stack: the rows are only there when it is.
  // Written for the nightly run, not run locally (docs/e2e.md).
  const name = `Download icons ${String(Date.now())}`
  await createRoom(name, 'a picture follows')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, name)
  await screen
    .getByTestId('composer-file')
    .setInputFiles(new URL('../fixtures/photo.png', import.meta.url).pathname)
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('image-preview')).toBeVisible({
    timeout: 30_000
  })
  const photo = screen.getByTestId('message').last()
  await photo.getByTestId('message-hover').hover()
  await photo.getByTestId('message-more').click()
  await screen.getByTestId('message-download').hover()

  await expect(
    screen.getByTestId('message-download-drive').locator('svg')
  ).toBeVisible()
  await expect(
    screen.getByTestId('message-download-device').locator('svg')
  ).toBeVisible()
})
