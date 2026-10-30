import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { createEmptyRoom, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const SEND = '**/send/m.room.message/**'
const UPLOAD = '**/_matrix/media/*/upload*'
const PHOTO = new URL('../fixtures/photo.png', import.meta.url).pathname

test('a sent message shows at once, before the server answers', async fixtures => {
  const { browser, screen } = fixtures
  const stamp = String(Date.now())
  const name = `Echo ${stamp}`
  const text = `at once ${stamp}`
  await createRoom(name, 'Hello')
  // The client in the page, as where there is no shared worker (D19): the
  // routes of the page see its requests
  await browser.addInitScript('delete window.SharedWorker')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  // The server holds the message until released
  let release = () => {}
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  await browser.route(SEND, async route => {
    await held
    await route.continue()
  })
  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').click()

  const message = screen.getByTestId('message').filter({ hasText: text })
  await expect(message).toBeVisible({ timeout: 1_000 })

  release()
  await expect(message.getByTestId('message-sending')).toHaveCount(0, {
    timeout: 30_000
  })
})

test('the first file sent in a new room shows at once, without the empty card (Dxxx)', async fixtures => {
  const { browser, screen } = fixtures
  const name = `First file ${String(Date.now())}`
  await browser.addInitScript('delete window.SharedWorker')
  await signIn(fixtures)
  await createEmptyRoom(name)
  await openRoom(fixtures, name)
  await expect(
    screen.getByText('Congratulations on your new chat!')
  ).toBeVisible({ timeout: 30_000 })

  // The server holds the upload until released
  let release = () => {}
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  await browser.route(UPLOAD, async route => {
    await held
    await route.continue()
  })
  await screen.getByTestId('composer-file').setInputFiles(PHOTO)
  await screen
    .getByTestId('attachment-dialog')
    .getByTestId('composer-send')
    .click()

  await expect(screen.getByTestId('outgoing-attachment')).toBeVisible({
    timeout: 1_000
  })
  await expect(screen.getByTestId('empty-conversation')).toHaveCount(0)

  // Any frame where the card comes back, between the bubble and its message
  await browser.evaluate(() => {
    const seen = window as unknown as { emptyCardShown?: boolean }
    seen.emptyCardShown = false
    new MutationObserver(() => {
      if (document.querySelector('[data-testid="empty-conversation"]'))
        seen.emptyCardShown = true
    }).observe(document.body, { childList: true, subtree: true })
  })
  release()
  await expect(screen.getByTestId('outgoing-attachment')).toHaveCount(0, {
    timeout: 30_000
  })
  await expect(screen.getByTestId('message')).toHaveCount(1)
  expect(
    await browser.evaluate(
      () =>
        (window as unknown as { emptyCardShown?: boolean }).emptyCardShown ===
        true
    )
  ).toBe(false)
})
