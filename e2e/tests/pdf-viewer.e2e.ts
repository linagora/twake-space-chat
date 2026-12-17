import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, type Fixtures } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PDF = new URL('../fixtures/report.pdf', import.meta.url).pathname

const showsPdf = (shows: boolean): string =>
  `Object.defineProperty(navigator, 'pdfViewerEnabled', { get: () => ${String(shows)} })`

async function sendPdf(fixtures: Fixtures, name: string) {
  const { screen } = fixtures
  await createRoom(name, 'The report')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await screen.getByTestId('composer-file').setInputFiles(PDF)
  await screen.getByTestId('composer-send').click()
  const file = screen
    .getByTestId('message')
    .getByRole('button', { name: /report\.pdf/ })
  await expect(file).toBeVisible({ timeout: 30_000 })
  return file
}

test('a user reads a PDF sent in a room without downloading it', async ({
  app,
  browser,
  screen
}) => {
  await browser.addInitScript(showsPdf(true))
  const file = await sendPdf(
    { app, browser, screen },
    `Pdf viewer ${String(Date.now())}`
  )
  await file.click()

  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer).toContainText('report.pdf')
  await expect(viewer.getByTestId('pdf-viewer-frame')).toBeVisible()
  await expect(viewer.getByTestId('pdf-viewer-frame')).toHaveAttribute(
    'src',
    /#toolbar=0$/
  )
  await expect(viewer.getByTestId('image-viewer-download')).toBeVisible()
  await viewer.getByRole('button', { name: 'Close' }).click()
  await expect(viewer).toHaveCount(0)
})

test('where the browser shows no PDF, its chip downloads it', async ({
  app,
  browser,
  screen
}) => {
  await browser.addInitScript(showsPdf(false))
  const file = await sendPdf(
    { app, browser, screen },
    `Pdf download ${String(Date.now())}`
  )
  await file.hover()
  await expect(screen.getByRole('tooltip')).toHaveText('Download report.pdf')
  await file.click()
  await expect(screen.getByTestId('image-viewer')).toHaveCount(0)
})
