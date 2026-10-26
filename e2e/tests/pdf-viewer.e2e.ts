// A PDF of a message opens in the viewer, shown by the browser, with its
// download and its close; never downloaded on a click alone.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const PDF = new URL('../fixtures/report.pdf', import.meta.url).pathname

// Whether the browser shows PDFs: pinned, the headless one of the run may not
const showsPdf = (shows: boolean): string =>
  `Object.defineProperty(navigator, 'pdfViewerEnabled', { get: () => ${String(shows)} })`

async function sendPdf(fixtures: Parameters<typeof signIn>[0], name: string) {
  const { screen } = fixtures
  await createRoom(name, 'The report')
  await signIn(fixtures)
  await openRoom(fixtures, name)
  await screen.getByTestId('composer-file').setInputFiles(PDF)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()
  const file = screen
    .getByTestId('message')
    .getByRole('button', { name: /report\.pdf/ })
  await expect(file).toBeVisible({ timeout: 30_000 })
  return file
}

test('a user reads a PDF sent in a room without downloading it', async fixtures => {
  const { screen, browser } = fixtures
  await browser.addInitScript(showsPdf(true))
  const file = await sendPdf(fixtures, `Pdf viewer ${String(Date.now())}`)
  await file.click()

  const viewer = screen.getByTestId('image-viewer')
  await expect(viewer).toContainText('report.pdf')
  await expect(viewer.getByTestId('pdf-viewer-frame')).toBeVisible()
  // The viewer's own header names and downloads it: no browser toolbar (#698)
  await expect(viewer.getByTestId('pdf-viewer-frame')).toHaveAttribute(
    'src',
    /#toolbar=0$/
  )
  await expect(viewer.getByTestId('image-viewer-download')).toBeVisible()
  await viewer.getByRole('button', { name: 'Close' }).click()
  await expect(viewer).toHaveCount(0)
})

test('where the browser shows no PDF, its chip downloads it', async fixtures => {
  const { screen, browser } = fixtures
  await browser.addInitScript(showsPdf(false))
  const file = await sendPdf(fixtures, `Pdf download ${String(Date.now())}`)
  await file.hover()
  await expect(screen.getByRole('tooltip')).toHaveText('Download report.pdf')
  await file.click()
  await expect(screen.getByTestId('image-viewer')).toHaveCount(0)
})
