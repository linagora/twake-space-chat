import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn, type Fixtures } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname

async function roomWithPhoto(fixtures: Fixtures, name: string): Promise<void> {
  const { screen } = fixtures
  await createRoom(name, 'Save image')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
  await expect(
    screen.getByTestId('image-preview').getByRole('img')
  ).toBeVisible({ timeout: 30_000 })
}

async function watchDownloads({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  await browser.evaluate(() => {
    const seen: string[] = []
    Object.assign(window, { seenDownloads: seen })
    const click = HTMLAnchorElement.prototype.click
    HTMLAnchorElement.prototype.click = function () {
      if (this.download) seen.push(this.download)
      click.call(this)
    }
  })
}

const seenDownloads = ({
  browser
}: Pick<Fixtures, 'browser'>): Promise<string[]> =>
  browser.evaluate(
    () => (window as unknown as { seenDownloads: string[] }).seenDownloads
  )

async function watchContextMenu({
  browser
}: Pick<Fixtures, 'browser'>): Promise<void> {
  await browser.evaluate(() => {
    document.addEventListener('contextmenu', event => {
      document.body.dataset.contextMenuPrevented = String(
        event.defaultPrevented
      )
    })
  })
}

const savesAnImage = (
  { browser }: Pick<Fixtures, 'browser'>,
  selector: string
): Promise<boolean> =>
  browser.evaluate((css: string) => {
    const src = document.querySelector(css)?.getAttribute('src') ?? ''
    const isTakenByApp = document.body.dataset.contextMenuPrevented === 'true'
    return isTakenByApp || !src.includes('/_matrix/client/v1/media/')
  }, selector)

test('a right click on the image of a message opens the menu of the message, whose « Download » saves it under its name', async ({
  app,
  browser,
  screen
}) => {
  await roomWithPhoto(
    { app, browser, screen },
    `Save bubble ${String(Date.now())}`
  )
  await watchContextMenu({ browser })
  await watchDownloads({ browser })

  await screen
    .getByTestId('image-preview')
    .getByRole('img')
    .click({ button: 'right' })

  expect(
    await savesAnImage({ browser }, '[data-testid="image-preview"] img')
  ).toBe(true)
  await screen.getByTestId('message-download').click()
  await expect.poll(() => seenDownloads({ browser })).toEqual(['photo.png'])
})

test('the viewer gives the browser a picture to save, and its « Download » saves it under its name', async ({
  app,
  browser,
  screen
}) => {
  await roomWithPhoto(
    { app, browser, screen },
    `Save viewer ${String(Date.now())}`
  )
  await screen.getByTestId('image-preview').click()
  const viewer = screen.getByTestId('image-viewer')
  const image = viewer.getByRole('img', { name: 'photo.png' })
  await expect(image).toBeVisible({ timeout: 30_000 })
  await watchContextMenu({ browser })
  await watchDownloads({ browser })

  await screen.getByTestId('image-viewer-download').click()
  await expect.poll(() => seenDownloads({ browser })).toEqual(['photo.png'])

  await image.click({ button: 'right' })

  expect(
    await savesAnImage({ browser }, '[data-testid="image-viewer"] img')
  ).toBe(true)
})

test('a right click on a picture of the Media tab never offers a media URL of the homeserver to save', async ({
  app,
  browser,
  screen
}) => {
  await roomWithPhoto(
    { app, browser, screen },
    `Save media tab ${String(Date.now())}`
  )
  await showRoomInfo({ screen })
  await screen.getByTestId('info-tab-media').click()
  const tile = screen.getByRole('button', { name: 'photo.png' })
  await expect(tile).toBeVisible({ timeout: 30_000 })
  await expect
    .poll(
      () =>
        browser.evaluate(
          () =>
            document.querySelector<HTMLImageElement>(
              '[data-testid="media-tile"] img'
            )?.naturalWidth ?? 0
        ),
      { timeout: 30_000 }
    )
    .toBeGreaterThan(0)
  await watchContextMenu({ browser })

  await tile.click({ button: 'right' })

  expect(
    await savesAnImage({ browser }, '[data-testid="media-tile"] img')
  ).toBe(true)
})
