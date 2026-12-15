// Twake Mail starts the cozy intent SHARE on `io.cozy.mails`; Chat serves it
// at `/intents` (contract C4): the user picks a room, adds a comment, and one
// message goes out with the mail quoted. Twake Mail is played here by a page
// that frames `/intents` and speaks cozy-interapp's protocol (`ready`, then
// the data; `done` or `cancel` back). Not run by hand: nightly only (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn, type Fixtures } from './flows'
import { bobReadsLastContent, createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const INTENT_ID = 'mail-e2e'
const MAIL_PAGE = '/mail-e2e'
const MAIL = {
  subject: 'Quarterly report',
  from: { name: 'Carol Mail', email: 'carol@mail.test' },
  date: '2026-12-10T09:30:00.000Z',
  excerpt: 'The numbers are in.\nSee the attached sheet.',
  mailUrl: 'https://mail.twake.test/#/mailbox/inbox/42'
}

/** Twake Mail: frames the intent, hands the data over, keeps what comes back. */
async function playTwakeMail(
  { browser }: Pick<Fixtures, 'browser'>,
  data: unknown
): Promise<void> {
  await browser.route(`**/intents/${INTENT_ID}*`, route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      json: {
        data: {
          id: INTENT_ID,
          attributes: {
            action: 'SHARE',
            type: 'io.cozy.mails',
            client: '*',
            services: [{ href: `/intents?intent=${INTENT_ID}` }]
          }
        }
      }
    })
  )
  await browser.route(`**${MAIL_PAGE}`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: `<!doctype html><html lang="en"><title>Twake Mail</title><body style="margin:0"><main><h1>Mail</h1>
<iframe title="Chat" style="border:0;width:100vw;height:90vh" src="/intents?intent=${INTENT_ID}"></iframe></main>
<script>
window.__result = null
window.addEventListener('message', event => {
  const message = event.data || {}
  if (message.type === 'intent-${INTENT_ID}:ready') {
    event.source.postMessage(${JSON.stringify(data ?? null)}, event.origin)
  }
  if (message.type === 'intent-${INTENT_ID}:done') window.__result = { done: message.document ?? null }
  if (message.type === 'intent-${INTENT_ID}:cancel') window.__result = { cancelled: true }
})
</script></body></html>`
    })
  )
}

test('a user shares an e-mail of Twake Mail in a room with a comment', async ({
  app,
  browser,
  screen
}) => {
  const name = `Mail share ${String(Date.now())}`
  const roomId = await createRoom(name, 'Mail goes here')
  await playTwakeMail({ browser }, MAIL)
  await signIn({ app, browser, screen })
  await app.open(MAIL_PAGE)

  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByText('Quarterly report').first()).toBeVisible({
    timeout: 30_000
  })
  await chat.getByRole('searchbox', { name: /search/i }).fill(name)
  await chat.getByRole('radio', { name }).click()
  await chat.getByRole('textbox', { name: /comment/i }).fill('Can you look?')
  await chat.getByRole('button', { name: 'Send' }).click()

  // Another member reads one plain message: the comment, then the quote
  await expect
    .poll(async () => (await bobReadsLastContent(roomId)).body, {
      timeout: 30_000
    })
    .toMatch(/^Can you look\?\n\n> /)
  const content = await bobReadsLastContent(roomId)
  expect(content.msgtype).toBe('m.text')
  expect(content.body).toContain('Quarterly report')
  expect(content.body).toContain(
    '[Open in Mail](https://mail.twake.test/#/mailbox/inbox/42)'
  )
  expect(
    Object.keys(content).filter(key => key.startsWith('app.twake'))
  ).toEqual([])

  // Mail gets the room, the event and the permalink of Chat
  await expect
    .poll(
      () =>
        browser.evaluate(
          () => (window as never as { __result: unknown }).__result
        ),
      {
        timeout: 30_000
      }
    )
    .toMatchObject({
      done: {
        roomId,
        eventId: expect.stringMatching(/^\$/),
        url: expect.stringContaining(
          `/rooms/${encodeURIComponent(roomId)}?event=`
        )
      }
    })
})

test('a user cancels the share: nothing is posted and Mail is told', async ({
  app,
  browser,
  screen
}) => {
  const name = `Mail cancel ${String(Date.now())}`
  const roomId = await createRoom(name, 'Stays alone')
  await playTwakeMail({ browser }, MAIL)
  await signIn({ app, browser, screen })
  await app.open(MAIL_PAGE)

  const chat = browser.frameLocator('iframe[title="Chat"]')
  await chat.getByRole('radio', { name }).click({ timeout: 30_000 })
  await chat.getByRole('button', { name: 'Cancel' }).click()

  await expect
    .poll(
      () =>
        browser.evaluate(
          () => (window as never as { __result: unknown }).__result
        ),
      {
        timeout: 30_000
      }
    )
    .toEqual({ cancelled: true })
  expect((await bobReadsLastContent(roomId)).body).toBe('Stays alone')
})

test('an e-mail Chat cannot read is told, with a way out', async ({
  app,
  browser,
  screen
}) => {
  await playTwakeMail({ browser }, { subject: 'No sender' })
  await signIn({ app, browser, screen })
  await app.open(MAIL_PAGE)

  const chat = browser.frameLocator('iframe[title="Chat"]')
  await expect(chat.getByRole('alert')).toBeVisible({ timeout: 30_000 })
  await chat.getByRole('button', { name: 'Close' }).click()

  await expect
    .poll(
      () =>
        browser.evaluate(
          () => (window as never as { __result: unknown }).__result
        ),
      {
        timeout: 30_000
      }
    )
    .toEqual({ cancelled: true })
})
