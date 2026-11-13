import { afterEach, describe, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signedIn, startCall } from './flows'
import { createRoom } from './rooms'

// Every test ends on a screen that must hold RGAA / WCAG 2.1 AA (phase 8)
afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

// The call drawn by the page of Meet in a frame (D657, D660 to D662), asked
// by the switch of the Development section (D658). Not run by the author
// (D616: the e2e run every night): written against a fake page of Meet that
// speaks twake-meet-embed v1, on an origin of its own.
const HOMESERVER = 'http://127.0.0.1:8008'
const MEET = 'http://127.0.0.1:9444'

// The page `/embed/<room>` of Meet: says `ready`, answers `join` with
// `joined`. Chat checks the origin and the window of what it hears, so the
// page speaks to its parent as Meet would. The load count shows a reload.
const FAKE_MEET = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fake Meet</title></head>
<body><main><h1>Fake Meet</h1><p id="state">waiting</p></main>
<script>
  const loads = Number(sessionStorage.getItem('loads') || '0') + 1
  sessionStorage.setItem('loads', String(loads))
  const say = (type, fields) =>
    parent.postMessage({ source: 'twake-meet-embed', v: 1, type, ...fields }, '*')
  addEventListener('message', event => {
    const data = event.data
    if (event.source !== parent || !data || data.source !== 'twake-meet-embed') return
    if (data.type === 'join' && typeof data.token === 'string') {
      document.getElementById('state').textContent = 'in the call (' + loads + ')'
      say('joined')
    }
  })
  say('ready')
</script></body></html>`

// The same page, which never answers `join`: the frame stays opening
const SILENT_MEET = FAKE_MEET.replace("say('joined')", '')

// The same page, which answers `join` with an error of Meet (token refused)
const ERROR_MEET = FAKE_MEET.replace(
  "say('joined')",
  "say('error', { code: 'token_rejected' })"
)

/**
 * A real click lands on the control: the element at the centre of the button
 * is the button (a click() of the runner works on a covered one too).
 */
async function expectReachable(
  { browser }: Parameters<Parameters<typeof test>[1]>[0],
  testId: string
): Promise<void> {
  await expect
    .poll(() =>
      browser.evaluate(id => {
        const button = document.querySelector('[data-testid="' + id + '"]')
        if (!button) return false
        const box = button.getBoundingClientRect()
        const hit = document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height / 2
        )
        return hit !== null && button.contains(hit)
      }, testId)
    )
    .toBe(true)
}

/** The well-known names a Meet, and that Meet is this origin (D662). */
async function meetIsHere(
  browser: Parameters<Parameters<typeof test>[1]>[0]['browser'],
  page: string = FAKE_MEET
): Promise<void> {
  const wellKnown = (await (
    await fetch(`${HOMESERVER}/.well-known/matrix/client`)
  ).json()) as Record<string, Record<string, unknown>>
  await browser.route(`${HOMESERVER}/.well-known/matrix/client`, route =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: {
        ...wellKnown,
        'app.twake.chat': {
          ...wellKnown['app.twake.chat'],
          meet: { base_url: MEET, features: {} }
        }
      }
    })
  )
  await browser.route(`${MEET}/embed/**`, route =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: page
    })
  )
}

/** Ten taps on the version line, then the switch of the section (D658). */
async function turnTheSwitchOn({
  browser,
  screen
}: Parameters<Parameters<typeof test>[1]>[0]): Promise<void> {
  await browser.setViewport({ width: 1280, height: 800 })
  await screen.getByTestId('open-settings').click()
  await screen.getByTestId('open-about').click()
  for (let i = 0; i < 10; i += 1) {
    await screen.getByTestId('app-version').click()
  }
  await screen.getByTestId('open-development').click()
  await screen.getByTestId('toggle-dev-meet-iframe').click()
  await expect(screen.getByTestId('toggle-dev-meet-iframe')).toBeChecked()
}

/** Meet says the user left, as its page would: a message from the frame. */
async function frameSays(
  { browser }: Parameters<Parameters<typeof test>[1]>[0],
  type: string,
  fields: Record<string, unknown> = {}
): Promise<void> {
  await browser.evaluate(
    ({ message, origin }) => {
      const frame = document.querySelector('iframe[src^="' + origin + '"]')
      window.dispatchEvent(
        new MessageEvent('message', {
          data: { source: 'twake-meet-embed', v: 1, ...message },
          origin,
          source:
            frame instanceof HTMLIFrameElement ? frame.contentWindow : null
        })
      )
    },
    { message: { type, ...fields }, origin: MEET }
  )
}

describe('the call in a frame of Meet', { serial: true }, () => {
  test(
    'asked by the switch: the frame shows, the call goes on detached across the rooms, and ends when Meet says the user left',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const stamp = String(Date.now())
      const callName = `Frame call ${stamp}`
      const roomId = await createRoom(callName, 'Hello')
      const otherName = `Frame other ${stamp}`
      await createRoom(otherName, 'Elsewhere')
      await meetIsHere(browser)
      try {
        await signedIn(fixtures)
        await turnTheSwitchOn(fixtures)
        await app.open(`/rooms/${encodeURIComponent(roomId)}`)

        // The call: the screen before it, then the frame, not the native view
        await startCall(fixtures)
        await screen.getByTestId('join-call').click()
        const host = screen.getByTestId('call-frame-host')
        await expect(host).toBeVisible({ timeout: 60_000 })
        await expect(screen.getByTestId('call-stage')).toHaveCount(0)
        // One iframe, on the address Meet gave the platform (the runner has
        // no chained locator: the page is asked)
        await expect
          .poll(() =>
            browser.evaluate(
              origin =>
                [...document.querySelectorAll('iframe')].filter(frame =>
                  frame.src.startsWith(origin + '/embed/')
                ).length,
              MEET
            )
          )
          .toBe(1)
        // `joined`: the user is announced, so the call shows as joined
        await expect(screen.getByTestId('start-call')).toHaveCount(0, {
          timeout: 60_000
        })

        // The same iframe, not a reload, whatever moves around it (D661)
        await browser.evaluate(() => {
          const frame = document.querySelector('iframe')
          if (frame) Object.assign(frame, { markedByTheTest: true })
        })

        // Another room: the call goes on in its window, the frame over it
        await openRoom(fixtures, otherName)
        await expect(screen.getByTestId('call-window')).toBeVisible()
        await expect(screen.getByTestId('call-frame-host')).toBeVisible()
        await expect
          .poll(() =>
            browser.evaluate(
              () =>
                (
                  document.querySelector('iframe') as unknown as {
                    markedByTheTest?: boolean
                  } | null
                )?.markedByTheTest === true
            )
          )
          .toBe(true)
        await expectNoAxeViolations(browser)

        // Meet says the user left: the frame and the window go away
        await frameSays(fixtures, 'left', { reason: 'user' })
        await expect(screen.getByTestId('call-frame-host')).toBeHidden()
        await expect(screen.getByTestId('call-window')).toHaveCount(0)
        await openRoom(fixtures, callName)
        await expect(screen.getByTestId('start-call')).toBeVisible({
          timeout: 30_000
        })
      } finally {
        await browser.evaluate(() => {
          localStorage.removeItem('twake-chat.dev.revealed')
          localStorage.removeItem('twake-chat.dev.meetIframe')
        })
      }
    }
  )

  test(
    'leave from Chat: the room offers Leave beside the frame, and the call ends without the button of Meet',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const callName = `Frame leave ${String(Date.now())}`
      const roomId = await createRoom(callName, 'Hello')
      await meetIsHere(browser)
      try {
        await signedIn(fixtures)
        await turnTheSwitchOn(fixtures)
        await app.open(`/rooms/${encodeURIComponent(roomId)}`)
        await startCall(fixtures)
        await screen.getByTestId('join-call').click()
        await expect(screen.getByTestId('call-frame-host')).toBeVisible({
          timeout: 60_000
        })

        // Chat draws the way out itself, outside the frame (D657)
        await expect(screen.getByTestId('leave-call')).toBeVisible()
        await expect(screen.getByTestId('call-detach')).toBeVisible()
        await expectNoAxeViolations(browser)

        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-frame-host')).toBeHidden()
        await expect(screen.getByTestId('call-window')).toHaveCount(0)
        await expect(screen.getByTestId('start-call')).toBeVisible({
          timeout: 30_000
        })
      } finally {
        await browser.evaluate(() => {
          localStorage.removeItem('twake-chat.dev.revealed')
          localStorage.removeItem('twake-chat.dev.meetIframe')
        })
      }
    }
  )

  test(
    'detach from the room: the call goes to its window with the same frame, Leave in the window ends it',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const callName = `Frame detach ${String(Date.now())}`
      const roomId = await createRoom(callName, 'Hello')
      await meetIsHere(browser)
      try {
        await signedIn(fixtures)
        await turnTheSwitchOn(fixtures)
        await app.open(`/rooms/${encodeURIComponent(roomId)}`)
        await startCall(fixtures)
        await screen.getByTestId('join-call').click()
        await expect(screen.getByTestId('call-frame-host')).toBeVisible({
          timeout: 60_000
        })
        await browser.evaluate(() => {
          const frame = document.querySelector('iframe')
          if (frame) Object.assign(frame, { markedByTheTest: true })
        })

        await screen.getByTestId('call-detach').click()
        await expect(screen.getByTestId('call-window')).toBeVisible()
        await expect(screen.getByTestId('call-frame-host')).toBeVisible()
        // Not a reload: the iframe of the room is the one in the window
        await expect
          .poll(() =>
            browser.evaluate(
              () =>
                (
                  document.querySelector('iframe') as unknown as {
                    markedByTheTest?: boolean
                  } | null
                )?.markedByTheTest === true
            )
          )
          .toBe(true)
        await expectNoAxeViolations(browser)

        // Leave is Chat's, so it stays in reach in a small window: seen AND
        // under the pointer, not behind the timeline the window lies over
        await expect(screen.getByTestId('leave-call')).toBeVisible()
        await expectReachable(fixtures, 'leave-call')
        await expectReachable(fixtures, 'call-detach')
        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-frame-host')).toBeHidden()
        await expect(screen.getByTestId('call-window')).toHaveCount(0)
      } finally {
        await browser.evaluate(() => {
          localStorage.removeItem('twake-chat.dev.revealed')
          localStorage.removeItem('twake-chat.dev.meetIframe')
        })
      }
    }
  )

  test(
    'leave while the frame is opening: the screen before the call is gone and Leave is in reach',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const callName = `Frame opening ${String(Date.now())}`
      const roomId = await createRoom(callName, 'Hello')
      await meetIsHere(browser, SILENT_MEET)
      try {
        await signedIn(fixtures)
        await turnTheSwitchOn(fixtures)
        await app.open(`/rooms/${encodeURIComponent(roomId)}`)
        await startCall(fixtures)
        await screen.getByTestId('join-call').click()

        // Meet never says `joined`: the frame stays opening, and the screen
        // before the call does not cover the way out
        await expect(screen.getByTestId('call-frame-host')).toBeVisible({
          timeout: 60_000
        })
        await expect(screen.getByTestId('pre-call-dialog')).toHaveCount(0)
        await expect(screen.getByTestId('leave-call')).toBeVisible()
        await expectReachable(fixtures, 'leave-call')

        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-frame-host')).toBeHidden()
        await expect(screen.getByTestId('start-call')).toBeVisible({
          timeout: 30_000
        })
      } finally {
        await browser.evaluate(() => {
          localStorage.removeItem('twake-chat.dev.revealed')
          localStorage.removeItem('twake-chat.dev.meetIframe')
        })
      }
    }
  )

  test(
    'Meet answers an error: a toast says the call could not be opened, no dialog, and Start a call comes back',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const roomId = await createRoom(`Frame error ${String(Date.now())}`, 'Hi')
      await meetIsHere(browser, ERROR_MEET)
      try {
        await signedIn(fixtures)
        await turnTheSwitchOn(fixtures)
        await app.open(`/rooms/${encodeURIComponent(roomId)}`)
        await startCall(fixtures)
        await screen.getByTestId('join-call').click()

        // One error toast (it stays until closed); the screen before the
        // call is gone and holds no alert of its own
        await expect(
          screen.getByText(
            'The call could not be opened. Try again in a moment.'
          )
        ).toBeVisible({ timeout: 60_000 })
        await expect(screen.getByTestId('pre-call-dialog')).toHaveCount(0)
        await expect(screen.getByTestId('call-error')).toHaveCount(0)
        await expect(screen.getByTestId('call-frame-host')).toBeHidden()
        await expect(screen.getByTestId('start-call')).toBeVisible()
        await expectNoAxeViolations(browser)
      } finally {
        await browser.evaluate(() => {
          localStorage.removeItem('twake-chat.dev.revealed')
          localStorage.removeItem('twake-chat.dev.meetIframe')
        })
      }
    }
  )

  test(
    'switch off (the default): the call is the native one, with no frame',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const roomId = await createRoom(`Native call ${String(Date.now())}`, 'Hi')
      await meetIsHere(browser)
      await signedIn(fixtures)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)

      await startCall(fixtures)
      await screen.getByTestId('join-call').click()

      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      await expect(screen.getByTestId('call-frame-host')).toBeHidden()
      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    }
  )
})
