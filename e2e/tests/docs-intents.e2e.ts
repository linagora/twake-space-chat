// « Create a document » in the menu of a message, and the links to Twake Docs
// (TWAKE_DOCS_URL): the cozy-stack intents CREATE then OPEN on
// `application/vnd.twake.docs`, shown in one dialog of Chat. The stack of the
// workplace and the pages of Docs that serve the intents are stubs
// (`routeTwakeServices`), which speak cozy-interapp as the real ones do.
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createRoom } from './rooms'
import { INTENT, routeTwakeServices } from './twakeServices'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const DOCS = 'https://docs.twake.test'
const ENV = [`window.TWAKE_DOCS_URL = '${DOCS}'`]
const DOCUMENT = `${DOCS}/docs/0b9f2c1e-7a3d-4c55-9e01-5d2f6a8b1c34/`

/**
 * The page of Docs served for the intents. CREATE (data `{ title, content }`)
 * shows what it got and ends with the document made when the test clicks
 * « Done »; OPEN (data `{ url }`) shows the link, and stays until Chat closes it.
 */
const DOCS_PAGE = `<!doctype html><html lang="en"><title>Twake Docs</title><body><main><script>
let started = false
window.addEventListener('message', event => {
  const data = event.data
  if (started || !data || data.type) return
  started = true
  const main = document.querySelector('main')
  const heading = document.createElement('h1')
  const body = document.createElement('p')
  if (typeof data.content === 'string') {
    heading.textContent = data.title
    body.textContent = data.content
  } else {
    heading.textContent = 'Opened'
    body.textContent = data.url
  }
  main.append(heading, body)
  parent.postMessage({ type: '${INTENT}:readyToUse' }, '*')
  if (typeof data.content === 'string') {
    const done = document.createElement('button')
    done.textContent = 'Done'
    done.addEventListener('click', () => parent.postMessage({ type: '${INTENT}:done', document: { id: 'd1', url: '${DOCUMENT}' } }, '*'))
    main.append(done)
  }
})
parent.postMessage({ type: '${INTENT}:ready' }, '*')
</script></main></body></html>`

const FRAME = '[data-testid="docs-picker"] iframe'

test('a user makes a document of a message, then reads it in the same dialog', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const text = `Plan of the week ${stamp}`
  const services = await routeTwakeServices(browser, DOCS_PAGE, ENV)
  const roomId = await createRoom(`Docs ${stamp}`, text)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Docs ${stamp}`)

  const message = screen.getByTestId('message').filter({ hasText: text })
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-more').click()
  await screen.getByRole('menuitem', { name: 'Create a document' }).click()

  // The first line is the title, and the link back to the message ends the text
  const docs = browser.frameLocator(FRAME)
  await expect(docs.getByRole('heading', { name: text })).toBeVisible({
    timeout: 30_000
  })
  await expect(docs.getByRole('main')).toContainText(
    `[From a message in Twake Chat](`
  )
  await expect(docs.getByRole('main')).toContainText(
    `/rooms/${encodeURIComponent(roomId)}?event=`
  )
  await docs.getByRole('button', { name: 'Done' }).click()

  // The document made is shown in the same dialog
  await expect(docs.getByRole('heading', { name: 'Opened' })).toBeVisible({
    timeout: 30_000
  })
  await expect(docs.getByRole('main')).toContainText(DOCUMENT)
  expect(JSON.parse(services.intent)).toMatchObject({
    data: { attributes: { action: 'OPEN', type: 'application/vnd.twake.docs' } }
  })

  const dialog = screen.getByRole('dialog', { name: 'Twake Docs' })
  await screen.getByTestId('docs-close').click()
  await expect(dialog).toHaveCount(0)
})

test('a click on a link to Twake Docs opens the document in a dialog of Chat', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const text = `Read ${DOCUMENT} ${stamp}`
  const services = await routeTwakeServices(browser, DOCS_PAGE, ENV)
  await createRoom(`Docs link ${stamp}`, text)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Docs link ${stamp}`)

  await screen
    .getByTestId('message')
    .filter({ hasText: stamp })
    .getByRole('link')
    .click()

  const docs = browser.frameLocator(FRAME)
  await expect(docs.getByRole('main')).toContainText(DOCUMENT, {
    timeout: 30_000
  })
  expect(JSON.parse(services.intent)).toMatchObject({
    data: { attributes: { action: 'OPEN', type: 'application/vnd.twake.docs' } }
  })
  const dialog = screen.getByRole('dialog', { name: 'Twake Docs' })
  await screen.getByTestId('docs-close').click()
  await expect(dialog).toHaveCount(0)
})

test('in an encrypted room, Chat warns before the text leaves the encryption', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const text = `Secret plan ${stamp}`
  await routeTwakeServices(browser, DOCS_PAGE, ENV)
  await createRoom(`Docs encrypted ${stamp}`, text, [], { encrypted: true })
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `Docs encrypted ${stamp}`)

  const message = screen.getByTestId('message').filter({ hasText: text })
  const create = async (): Promise<void> => {
    await message.getByTestId('message-hover').hover()
    await message.getByTestId('message-more').click()
    await screen.getByRole('menuitem', { name: 'Create a document' }).click()
  }
  const warning = screen.getByRole('dialog', {
    name: 'This conversation is encrypted'
  })

  // Cancelled: Docs is never opened
  await create()
  await expect(warning).toContainText(
    'The text will be sent to Twake Docs without end-to-end encryption.'
  )
  await warning.getByRole('button', { name: 'Close' }).click()
  await expect(warning).toHaveCount(0)
  await expect(
    screen.getByRole('dialog', { name: 'Create a document' })
  ).toHaveCount(0)

  // Accepted: Docs gets the message
  await create()
  await warning.getByRole('button', { name: 'Continue' }).click()
  await expect(
    browser.frameLocator(FRAME).getByRole('heading', { name: text })
  ).toBeVisible({ timeout: 30_000 })
})
