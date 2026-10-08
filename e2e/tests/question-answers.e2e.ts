// « Oui » / « Non » under the newest yes/no question of the assistant of the
// user, or of the creator of the platform (ASSISTANT_CREATOR_USER_ID): a
// click sends the answer as the user would type it, so encrypted in an
// encrypted room. Bob plays the asker, marking his questions as the harness
// of the assistant does (`app.twake.assistant.question`).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn } from './flows'
import { bobAsks, bobReadsLastContent, createRoom } from './rooms'

const HOMESERVER = 'http://127.0.0.1:8008'
const SEND_ENCRYPTED = '**/send/m.room.encrypted/**'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

test('« Oui » answers the newest question of the assistant, encrypted, sent again after a failure', async fixtures => {
  const { app, browser, screen } = fixtures
  const name = `Question ${String(Date.now())}`
  const roomId = await createRoom(name, 'Bonjour', [], { encrypted: true })
  // Bob plays the assistant of alice: ToM, answered here, says so (D27)
  await browser.route('http://127.0.0.1:3001/_twake/v1/bots/me', route =>
    route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'POST'
      },
      json: { userId: '@bob:localhost', deviceId: 'BOB', masterKey: 'none' }
    })
  )
  // The client in the page, as where there is no shared worker (D19): the
  // routes of the page do not see the requests of a shared worker
  await browser.addInitScript('delete window.SharedWorker')
  await bobAsks(roomId, 'Faut-il prévenir Pierre ?')
  await bobAsks(roomId, 'Puis-je envoyer le compte rendu ?')
  await signIn(fixtures)
  await expect(screen.getByTestId('room-list')).toBeVisible({ timeout: 30_000 })
  // The app in French: the answer is « oui », not « yes »
  await browser.evaluate(() => {
    localStorage.setItem(
      'twake-chat.display',
      JSON.stringify({ language: 'fr' })
    )
  })
  await app.open('/')
  await openRoom(fixtures, name)

  // Under the newest question, nowhere else
  const asked = screen
    .getByTestId('message')
    .filter({ hasText: 'Puis-je envoyer le compte rendu ?' })
  const answers = asked.getByRole('group', { name: 'Répondre à la question' })
  await expect(answers).toBeVisible({ timeout: 30_000 })
  await expect(screen.getByTestId('question-answers')).toHaveCount(1)
  await expectNoAxeViolations(browser)

  // Held on its way, then lost: the buttons wait, then say so
  let release = (): void => undefined
  const held = new Promise<void>(resolve => {
    release = resolve
  })
  await browser.route(SEND_ENCRYPTED, async route => {
    await held
    await route.abort()
  })
  const yes = answers.getByRole('button', { name: 'Oui' })
  const no = answers.getByRole('button', { name: 'Non' })
  await yes.click()
  // Waiting, « Oui » keeps the focus of the keyboard
  await expect(yes).toHaveAttribute('aria-disabled', 'true')
  await expect(no).toHaveAttribute('aria-disabled', 'true')
  await expect(yes).toBeFocused()
  release()
  const failed = asked.getByTestId('question-failed')
  await expect(failed).toContainText("La réponse n'a pas été envoyée.")
  // Only its retry: another answer would go as well
  await expect(yes).toHaveAttribute('aria-disabled', 'true')
  await expect(no).toHaveAttribute('aria-disabled', 'true')

  // Sent again, the same message: the buttons go, the room holds « oui »,
  // encrypted
  await browser.unroute(SEND_ENCRYPTED)
  await failed.getByRole('button', { name: 'Réessayer' }).click()
  await expect(screen.getByTestId('question-answers')).toHaveCount(0)
  await expect(screen.getByTestId('message').last()).toContainText('oui')
  await expect(screen.getByTestId('message-failed')).toHaveCount(0)
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 15_000 })
    .toMatchObject({ algorithm: 'm.megolm.v1.aes-sha2' })

  // The next test starts in the language of the browser again
  await browser.evaluate(() => {
    localStorage.removeItem('twake-chat.display')
  })
})

test('the creator gets « Yes » once named, a third party never; a written answer, in the room or a thread, or the expiry closes a question', async fixtures => {
  const { app, browser, screen } = fixtures
  const name = `Creator ${String(Date.now())}`
  const roomId = await createRoom(name, 'Hello', ['Any news?'])
  await bobAsks(roomId, 'Shall I book the room?')
  await signIn(fixtures)
  await openRoom(fixtures, name)

  // Bob is neither the assistant of alice nor the creator: no buttons
  const booking = screen
    .getByTestId('message')
    .filter({ hasText: 'Shall I book the room?' })
  await expect(booking).toBeVisible()
  await expect(screen.getByTestId('question-answers')).toHaveCount(0)

  // Named the creator in the environment of the app, he gets them
  await browser.route('**/.env.js', route =>
    route.fulfill({
      status: 200,
      contentType: 'text/javascript',
      body: [
        `window.HOMESERVER_URL = '${HOMESERVER}'`,
        "window.ASSISTANT_CREATOR_USER_ID = '@bob:localhost'"
      ].join('\n')
    })
  )
  await app.open('/')
  await openRoom(fixtures, name)
  await booking.getByRole('button', { name: 'Yes' }).click({ timeout: 30_000 })
  await expect(screen.getByTestId('question-answers')).toHaveCount(0)
  // The app in English: « yes »
  await expect
    .poll(() => bobReadsLastContent(roomId), { timeout: 15_000 })
    .toMatchObject({ body: 'yes' })

  // An expired question gets none
  await bobAsks(roomId, 'Was it yesterday?', Date.now() - 1000)
  await expect(
    screen.getByTestId('message').filter({ hasText: 'Was it yesterday?' })
  ).toBeVisible()
  await expect(screen.getByTestId('question-answers')).toHaveCount(0)

  // Alice writes rather than click: the question closes
  await bobAsks(roomId, 'Shall I invite Pierre?')
  await expect(
    screen
      .getByTestId('message')
      .filter({ hasText: 'Shall I invite Pierre?' })
      .getByTestId('question-answers')
  ).toBeVisible()
  await screen.getByTestId('composer-input').fill('Not yet')
  await screen.getByTestId('composer-send').click()
  await expect(screen.getByTestId('question-answers')).toHaveCount(0)

  // Alice writes in a thread: the harness takes it as an answer, it closes
  await bobAsks(roomId, 'Shall I call Pierre?')
  await expect(
    screen
      .getByTestId('message')
      .filter({ hasText: 'Shall I call Pierre?' })
      .getByTestId('question-answers')
  ).toBeVisible()
  await screen.getByTestId('thread-card').click()
  const thread = screen.getByTestId('thread-panel')
  await thread.getByTestId('composer-input').fill('Let me check')
  await thread.getByTestId('composer-send').click()
  await expect(thread).toContainText('Let me check')
  await expect(screen.getByTestId('question-answers')).toHaveCount(0)

  // Nobody answers: it closes when it expires
  await bobAsks(roomId, 'Shall I order lunch?', Date.now() + 15_000)
  const lunch = screen
    .getByTestId('message')
    .filter({ hasText: 'Shall I order lunch?' })
  await expect(lunch.getByTestId('question-answers')).toBeVisible()
  await expect(lunch.getByTestId('question-answers')).toHaveCount(0, {
    timeout: 30_000
  })
})
