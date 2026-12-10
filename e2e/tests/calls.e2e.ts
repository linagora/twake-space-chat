import { afterEach, describe, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { bobJoinsTheCall } from './callBob'
import { openRoom, signedIn, startCall } from './flows'
import {
  bobRoomAliceReadOnly,
  createRoom,
  createRoomWithOldMessage,
  putInSpace
} from './rooms'
import {
  LONG_NAME,
  UNBREAKABLE,
  aliceRoomWith,
  registerPerson
} from './worstCase'

// The calls through ToM and Meet (DECISION.md D30): the call itself (ring,
// media, encrypted direct rooms, two devices) and what Meet does in it
// beyond the media (recording, captions, transcription, raised hands).
// One at a time: every call rings Alice wherever she is, in a modal dialog,
// so two of these tests at once would ring each other.

type Fixtures = Parameters<Parameters<typeof test>[2]>[0]

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

/**
 * Waits for the incoming call and declines it: the dialog is modal. The
 * rings of the earlier tests of the group may still last (60 s, D579, and
 * their Bob left without a word): declined too, one after the other.
 */
async function declineRing(
  screen: Fixtures['screen'],
  expected = true
): Promise<void> {
  const dialog = screen.getByTestId('incoming-call')
  if (expected) await expect(dialog).toBeVisible({ timeout: 30_000 })
  else await dialog.waitFor({ timeout: 5_000 }).catch(() => undefined)
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (!(await dialog.isVisible().catch(() => false))) break
    // The ring may end between the look and the click: nothing to decline
    await screen
      .getByTestId('decline-call')
      .click({ timeout: 2_000 })
      .catch(() => undefined)
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  await expect(dialog).toHaveCount(0)
}

/**
 * Alice joins the call of the room from the e2e browser, without a
 * microphone. `people` are already in it (the button counts people, not
 * devices); `tiles` is what the grid shows once she is in.
 */
async function aliceJoins(
  fixtures: Fixtures,
  roomId: string,
  people: number,
  tiles = people + 1,
  options: { ring?: boolean } = {}
): Promise<void> {
  const { app, screen } = fixtures
  await signedIn(fixtures)
  // Whoever started the call rang the room (MSC4075): Alice is asked
  // wherever she is, unless her device cannot read the ring (`ring: false`)
  const rings = options.ring !== false
  if (rings) {
    await expect(screen.getByTestId('incoming-call')).toBeVisible({
      timeout: 30_000
    })
  }
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
  // The ring lasts 60 s (D579) and the dialog is modal: declined before
  // joining from the room, without a microphone
  await declineRing(screen, rings)
  const start = screen.getByTestId('start-call')
  await expect(start).toHaveAttribute(
    'aria-label',
    new RegExp(`Join the call \\(${String(people)} `),
    { timeout: 30_000 }
  )
  await start.click()
  await expect(screen.getByTestId('join-call')).toHaveText(
    new RegExp(`^Join the call \\(${String(people)} `)
  )
  await screen.getByTestId('join-call').click()
  await expect(screen.getByTestId('call-tile')).toHaveCount(tiles, {
    timeout: 30_000
  })
}

/** Bob's camera decodes in his tile (with a wrong key, no frame would). */
const bobVideoDecodes = (browser: Fixtures['browser']): Promise<boolean> =>
  browser.evaluate(() =>
    [...document.querySelectorAll('[data-testid="call-tile"]')].some(tile => {
      const video = tile.querySelector('video')
      return (
        tile.textContent?.includes('bob') === true &&
        video !== null &&
        video.videoWidth > 0
      )
    })
  )

/**
 * The notes the page played since this was first called: the ring (D106).
 * The sound itself cannot be heard here, the notes asked for can be counted.
 */
const notesPlayed = (browser: Fixtures['browser']): Promise<number> =>
  browser.evaluate(() => {
    const page = window as unknown as { notesPlayed?: number }
    if (page.notesPlayed === undefined) {
      page.notesPlayed = 0
      const create = AudioContext.prototype.createOscillator
      AudioContext.prototype.createOscillator = function (
        this: AudioContext
      ): OscillatorNode {
        page.notesPlayed = (page.notesPlayed ?? 0) + 1
        return create.call(this)
      }
    }
    return page.notesPlayed
  })

/** Bob's voice plays: a hidden audio element with data flowing. */
const soundFlows = (browser: Fixtures['browser']): Promise<boolean> =>
  browser.evaluate(() =>
    [...document.querySelectorAll('audio')].some(
      element => !element.paused && element.readyState >= 2
    )
  )

describe('calls', { serial: true }, () => {
  test(
    'a call detached keeps going in its window across the rooms, and comes back as it was',
    { timeout: 300_000 },
    async fixtures => {
      const { app, screen } = fixtures
      const stamp = String(Date.now())
      const callName = `Window call ${stamp}`
      const roomId = await createRoom(callName, 'Hello')
      const otherName = `Window other ${stamp}`
      await createRoom(otherName, 'Elsewhere')
      await signedIn(fixtures)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      await expect(screen.getByTestId('call-window')).toHaveCount(0)

      // Detached in its room: the conversation takes the room again
      await screen.getByTestId('call-detach').click()
      await expect(screen.getByTestId('call-window')).toBeVisible()
      await expect(screen.getByTestId('composer')).toBeVisible()

      // Its one button: the corners, without dragging
      await screen.getByTestId('call-window-menu').click()
      await screen.getByTestId('call-window-top-left').click()

      // Another room: the call stays, with its controls
      await openRoom(fixtures, otherName)
      await expect(screen.getByTestId('call-window')).toBeVisible()
      await expect(screen.getByTestId('leave-call')).toBeVisible()

      // Back in its room: still detached, the conversation stays free. By
      // the list: loading the page again would leave the call
      await openRoom(fixtures, callName)
      await expect(screen.getByTestId('call-window')).toBeVisible()
      await expect(screen.getByTestId('composer')).toBeVisible()

      // Back as it was: in its room, no larger window
      await screen.getByTestId('call-window-menu').click()
      await screen.getByTestId('call-window-expand').click()
      await expect(screen.getByTestId('call-window')).toHaveCount(0)
      await expect(screen.getByTestId('call-stage')).toBeVisible()

      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    }
  )

  test(
    'a call window pulled by its corner keeps the size it was let go at, whatever the pointer does after',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Pull window ${stamp}`, 'Hello')
      await signedIn(fixtures)
      await browser.evaluate(() => {
        localStorage.setItem(
          'twake-chat:call-window',
          JSON.stringify({ x: 200, y: 120, width: 420, height: 340 })
        )
      })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      await screen.getByTestId('call-detach').click()
      await expect(screen.getByTestId('call-window')).toBeVisible()
      const sizeOf = async (): Promise<[number, number]> => {
        const box = await screen.getByTestId('call-window').boundingBox()
        return [Math.round(box?.width ?? 0), Math.round(box?.height ?? 0)]
      }
      const [width, height] = await sizeOf()
      const box = await screen.getByTestId('call-window').boundingBox()
      if (!box) throw new Error('no call window')

      // Pull the bottom right corner out by hand, and let go
      const corner = { x: box.x + box.width - 3, y: box.y + box.height - 3 }
      await browser.mouse.move(corner.x, corner.y)
      await browser.mouse.down()
      await browser.mouse.move(corner.x + 40, corner.y + 20)
      await browser.mouse.move(corner.x + 80, corner.y + 40)
      await browser.mouse.up()
      const [pulledWidth, pulledHeight] = await sizeOf()
      expect(pulledWidth).toBeGreaterThan(width)
      expect(pulledHeight).toBeGreaterThan(height)

      // No button: over every edge and corner, and across the window, it
      // stays as it was let go
      const at = {
        x: corner.x + 80,
        y: corner.y + 40
      }
      for (const [x, y] of [
        [at.x, at.y],
        [at.x - 2, at.y - 2],
        [at.x + 1, at.y],
        [at.x - 100, at.y],
        [box.x + 3, box.y + 3],
        [box.x + 3, box.y + 100],
        [at.x - 100, box.y + 3]
      ] as const) {
        await browser.mouse.move(x, y)
      }
      expect(await sizeOf()).toEqual([pulledWidth, pulledHeight])

      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    }
  )

  test(
    'on a touch screen, every edge of the call window is a target of 24 px at least (D629)',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Touch window ${stamp}`, 'Hello')
      // A tablet held flat: the call floats in a window there (md and up)
      await browser.setViewport({ width: 1180, height: 820 })
      // The runner has no touch: a page that asks for it reads a coarse
      // pointer without hover, from its scripts (matchMedia) and, below,
      // from its style sheets
      await browser.addInitScript(() => {
        if (sessionStorage.getItem('e2e-coarse-pointer') !== '1') return
        const real = window.matchMedia.bind(window)
        window.matchMedia = (query: string): MediaQueryList =>
          real(
            query
              .replace(
                /\(\s*(any-)?pointer\s*:\s*coarse\s*\)/g,
                '(min-width: 0px)'
              )
              .replace(/\(\s*(any-)?hover\s*:\s*none\s*\)/g, '(min-width: 0px)')
              .replace(
                /\(\s*(any-)?pointer\s*:\s*fine\s*\)/g,
                '(max-width: 0px)'
              )
              .replace(
                /\(\s*(any-)?hover(\s*:\s*hover)?\s*\)/g,
                '(max-width: 0px)'
              )
          )
      })
      await signedIn(fixtures)
      await browser.evaluate(() => {
        sessionStorage.setItem('e2e-coarse-pointer', '1')
        // In the middle of the screen: every side of it can be pressed
        localStorage.setItem(
          'twake-chat:call-window',
          JSON.stringify({ x: 300, y: 200, width: 420, height: 340 })
        )
      })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      await screen.getByTestId('call-detach').click()
      await expect(screen.getByTestId('call-window')).toBeVisible()

      const reach = await browser.evaluate(() => {
        // The style sheets of a coarse pointer without hover
        const rewrite = (rules: CSSRuleList): void => {
          for (const rule of [...rules]) {
            if (rule instanceof CSSMediaRule) {
              rule.media.mediaText = rule.media.mediaText
                .replace(
                  /\(\s*(any-)?pointer\s*:\s*coarse\s*\)/g,
                  '(min-width: 0px)'
                )
                .replace(
                  /\(\s*(any-)?hover\s*:\s*none\s*\)/g,
                  '(min-width: 0px)'
                )
                .replace(
                  /\(\s*(any-)?pointer\s*:\s*fine\s*\)/g,
                  '(max-width: 0px)'
                )
                .replace(
                  /\(\s*(any-)?hover(\s*:\s*hover)?\s*\)/g,
                  '(max-width: 0px)'
                )
            }
            if ('cssRules' in rule) rewrite((rule as CSSGroupingRule).cssRules)
          }
        }
        for (const sheet of [...document.styleSheets]) {
          try {
            rewrite(sheet.cssRules)
          } catch {
            // A sheet of another origin: none of the app's
          }
        }
        const frame = document
          .querySelector('[data-testid="call-window"]')
          ?.getBoundingClientRect()
        if (!frame) throw new Error('no call window')
        /** Pixels of a line, 60 px each side of `at`, that press `edge`. */
        const hits = (
          edge: string,
          line: (offset: number) => [number, number]
        ): number => {
          let count = 0
          for (let offset = -60; offset <= 60; offset += 1) {
            const [x, y] = line(offset)
            if (
              document
                .elementFromPoint(x, y)
                ?.closest(`[data-testid="call-window-edge-${edge}"]`)
            ) {
              count += 1
            }
          }
          return count
        }
        const { left, right, top, bottom } = frame
        const midX = (left + right) / 2
        const midY = (top + bottom) / 2
        const across = (y: number, x: number) => (o: number) =>
          [x + o, y] as [number, number]
        const down = (x: number, y: number) => (o: number) =>
          [x, y + o] as [number, number]
        // A side across its line; a corner along both its sides
        const menu = document
          .querySelector('[data-testid="call-window-menu"]')
          ?.getBoundingClientRect()
        const title = document
          .querySelector('[data-testid="call-window-bar"]')
          ?.getBoundingClientRect()
        return {
          n: hits('n', down(midX, top)),
          s: hits('s', down(midX, bottom - 1)),
          w: hits('w', across(midY, left)),
          e: hits('e', across(midY, right - 1)),
          nwAcross: hits('nw', across(top, left)),
          nwDown: hits('nw', down(left, top)),
          neAcross: hits('ne', across(top, right - 1)),
          neDown: hits('ne', down(right - 1, top)),
          swAcross: hits('sw', across(bottom - 1, left)),
          swDown: hits('sw', down(left, bottom - 1)),
          seAcross: hits('se', across(bottom - 1, right - 1)),
          seDown: hits('se', down(right - 1, bottom - 1)),
          // The larger edges leave the button and the bar their presses
          menuPressed:
            menu !== undefined &&
            document
              .elementFromPoint(
                menu.left + menu.width / 2,
                menu.top + menu.height / 2
              )
              ?.closest('[data-testid="call-window-menu"]') != null,
          barPressed:
            title !== undefined &&
            document
              .elementFromPoint(midX, title.top + title.height / 2)
              ?.closest('[data-testid="call-window-bar"]') != null
        }
      })
      const { menuPressed, barPressed, ...edges } = reach
      for (const [edge, pixels] of Object.entries(edges)) {
        expect({ edge, pixels: Number(pixels) >= 24 }).toEqual({
          edge,
          pixels: true
        })
      }
      expect(menuPressed).toBe(true)
      expect(barPressed).toBe(true)

      await browser.evaluate(() => {
        sessionStorage.removeItem('e2e-coarse-pointer')
      })
      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      await browser.setViewport({ width: 1280, height: 720 })
    }
  )

  test(
    'a call pops out of the tab into a window of its own, and comes back as it was',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      // Chrome calls the handler of the media session when the user leaves
      // the tab; Playwright cannot leave it, nor click in that window. The
      // page keeps the handler the app set, and calls it at a key press: the
      // window needs a gesture of the user, as the tab switch gives Chrome
      await browser.addInitScript(() => {
        type Handler = ((details: { action: string }) => void) | null
        const page = window as unknown as {
          pipHandler?: Handler
          pipArmed?: boolean
        }
        const session = navigator.mediaSession
        const set = session.setActionHandler.bind(session)
        session.setActionHandler = (action, handler) => {
          set(action, handler)
          if (action === 'enterpictureinpicture') {
            page.pipHandler = handler as Handler
          }
        }
        document.addEventListener('keydown', event => {
          if (event.key !== 'Shift' || page.pipArmed !== true) return
          page.pipArmed = false
          page.pipHandler?.({ action: 'enterpictureinpicture' })
        })
      })
      const isOffered = (): Promise<boolean> =>
        browser.evaluate(
          () =>
            typeof (window as unknown as { pipHandler?: unknown })
              .pipHandler === 'function'
        )
      /** What the window of its own shows, null while none is open. */
      const popped = (): Promise<string[] | null> =>
        browser.evaluate(() => {
          const shown = (
            window as unknown as {
              documentPictureInPicture?: { window: Window | null }
            }
          ).documentPictureInPicture?.window?.document
          if (!shown) return null
          return ['call-stage', 'leave-call'].filter(
            id => shown.querySelector(`[data-testid="${id}"]`) !== null
          )
        })
      const popOut = async (): Promise<void> => {
        await browser.evaluate(() => {
          ;(window as unknown as { pipArmed?: boolean }).pipArmed = true
        })
        await browser.keyboard.press('Shift')
        await expect
          .poll(popped, { timeout: 15_000 })
          .toEqual(['call-stage', 'leave-call'])
      }

      const stamp = String(Date.now())
      const roomId = await createRoom(`Pop out call ${stamp}`, 'Hello')
      await signedIn(fixtures)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      const hasWindow = await browser.evaluate(
        () => 'documentPictureInPicture' in window
      )
      expect(await isOffered()).toBe(false)
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })

      if (!hasWindow) {
        // A browser without the window (Firefox, Safari, a Chromium built
        // without it): nothing offered, the call stays in its room
        expect(await isOffered()).toBe(false)
        await expect(screen.getByTestId('call-window')).toHaveCount(0)
        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-stage')).toHaveCount(0)
        return
      }

      // The tab left: the call, with its controls, in the window of its own
      await expect.poll(isOffered, { timeout: 15_000 }).toBe(true)
      await popOut()
      // Drawn once: neither large in the room, nor in the window of the page
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      await expect(screen.getByTestId('call-window')).toHaveCount(0)
      await expect(screen.getByTestId('composer')).toBeVisible()
      // It looks like the page
      expect(
        await browser.evaluate(() => {
          const shown = (
            window as unknown as {
              documentPictureInPicture?: { window: Window | null }
            }
          ).documentPictureInPicture?.window?.document
          return (
            shown?.documentElement.getAttribute('data-theme') ===
            document.documentElement.getAttribute('data-theme')
          )
        })
      ).toBe(true)

      // Closed by the user (or by Chrome on the way back to the tab): the
      // call goes back to its room and goes on
      await browser.evaluate(() => {
        ;(
          window as unknown as {
            documentPictureInPicture?: { window: Window | null }
          }
        ).documentPictureInPicture?.window?.close()
      })
      await expect(screen.getByTestId('call-stage')).toBeVisible()
      await expect(screen.getByTestId('leave-call')).toBeVisible()
      await expect(screen.getByTestId('call-window')).toHaveCount(0)

      // Out again, and hung up from that window: it closes, the call ends,
      // and nothing is left to pop out
      await popOut()
      await browser.evaluate(() => {
        const shown = (
          window as unknown as {
            documentPictureInPicture?: { window: Window | null }
          }
        ).documentPictureInPicture?.window?.document
        shown?.querySelector<HTMLElement>('[data-testid="leave-call"]')?.click()
      })
      await expect.poll(popped, { timeout: 15_000 }).toBeNull()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      await expect.poll(isOffered, { timeout: 15_000 }).toBe(false)
    }
  )

  test(
    'a call pops out of the tab from the menu of its window, and comes back to it',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      /** What the window of its own shows, null while none is open. */
      const popped = (): Promise<string[] | null> =>
        browser.evaluate(() => {
          const shown = (
            window as unknown as {
              documentPictureInPicture?: { window: Window | null }
            }
          ).documentPictureInPicture?.window?.document
          if (!shown) return null
          return ['call-stage', 'leave-call'].filter(
            id => shown.querySelector(`[data-testid="${id}"]`) !== null
          )
        })

      const stamp = String(Date.now())
      const roomId = await createRoom(`Pop out by hand ${stamp}`, 'Hello')
      await signedIn(fixtures)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      const hasWindow = await browser.evaluate(
        () => 'documentPictureInPicture' in window
      )
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      await screen.getByTestId('call-detach').click()
      await expect(screen.getByTestId('call-window')).toBeVisible()
      await screen.getByTestId('call-window-menu').click()

      if (!hasWindow) {
        // Safari: the menu without the item, the call in its window
        await expect(screen.getByTestId('call-window-expand')).toBeVisible()
        await expect(screen.getByTestId('call-window-pop-out')).toHaveCount(0)
        await screen.getByTestId('call-window-expand').click()
        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-stage')).toHaveCount(0)
        return
      }

      // A click, the gesture the window needs: the call out of the tab
      await screen.getByTestId('call-window-pop-out').click()
      await expect
        .poll(popped, { timeout: 15_000 })
        .toEqual(['call-stage', 'leave-call'])
      // Drawn once: not in the window of the page
      await expect(screen.getByTestId('call-window')).toHaveCount(0)
      await expect(screen.getByTestId('composer')).toBeVisible()

      // Closed by the user: back in its window of the page, still going
      await browser.evaluate(() => {
        ;(
          window as unknown as {
            documentPictureInPicture?: { window: Window | null }
          }
        ).documentPictureInPicture?.window?.close()
      })
      await expect(screen.getByTestId('call-window')).toBeVisible()
      await expect(screen.getByTestId('leave-call')).toBeVisible()

      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-window')).toHaveCount(0)
    }
  )

  test(
    'a call out of the tab is never lost: the page says so, brings it back and hangs up',
    { timeout: 300_000 },
    async fixtures => {
      // In Arc the window vanished with no word to the page: the call went
      // on, shown nowhere (Clément, 2026-11-09). The page keeps a way to it
      const { app, browser, screen } = fixtures
      const popped = (): Promise<boolean> =>
        browser.evaluate(() =>
          Boolean(
            (
              window as unknown as {
                documentPictureInPicture?: { window: Window | null }
              }
            ).documentPictureInPicture?.window
          )
        )

      const stamp = String(Date.now())
      const roomId = await createRoom(`Never lost ${stamp}`, 'Hello')
      await signedIn(fixtures)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      const hasWindow = await browser.evaluate(
        () => 'documentPictureInPicture' in window
      )
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      await screen.getByTestId('call-detach').click()
      await expect(screen.getByTestId('call-window')).toBeVisible()
      if (!hasWindow) {
        // Nothing pops out, so nothing to tell
        await expect(screen.getByTestId('call-popped-out')).toHaveCount(0)
        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-window')).toHaveCount(0)
        return
      }
      const popOutByHand = async (): Promise<void> => {
        await screen.getByTestId('call-window-menu').click()
        await screen.getByTestId('call-window-pop-out').click()
        await expect.poll(popped, { timeout: 15_000 }).toBe(true)
      }

      // Out of the tab: the page says the call goes on, with its two ways
      await popOutByHand()
      await expect(screen.getByTestId('call-window')).toHaveCount(0)
      await expect(screen.getByTestId('call-popped-out')).toBeVisible()
      await expect(screen.getByTestId('call-bring-back')).toBeVisible()
      await expect(
        screen.getByRole('button', { name: 'Leave the call' })
      ).toBeVisible()

      // Brought back from the page: the window closes, the call is back
      await screen.getByTestId('call-bring-back').click()
      await expect.poll(popped, { timeout: 15_000 }).toBe(false)
      await expect(screen.getByTestId('call-window')).toBeVisible()
      await expect(screen.getByTestId('call-popped-out')).toHaveCount(0)

      // Out again, and hung up from the page: the call ends, the window too
      await popOutByHand()
      await screen.getByRole('button', { name: 'Leave the call' }).click()
      await expect.poll(popped, { timeout: 15_000 }).toBe(false)
      await expect(screen.getByTestId('call-popped-out')).toHaveCount(0)
      await expect(screen.getByTestId('call-window')).toHaveCount(0)
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    }
  )

  test(
    'with « Pop calls out into a window » on, the click that starts a call opens it in its window',
    { timeout: 300_000 },
    async fixtures => {
      // Settings › Personalization (Clément, 2026-11-25), off by default: on,
      // the call opens in its window of the system (D618/D619) at the click
      // of « Start a call », a gesture Playwright gives as a user would. The
      // browser keeps the choice: the test turns it off again before it ends
      const { app, browser, screen } = fixtures
      const popped = (): Promise<string[] | null> =>
        browser.evaluate(() => {
          const shown = (
            window as unknown as {
              documentPictureInPicture?: { window: Window | null }
            }
          ).documentPictureInPicture?.window?.document
          if (!shown) return null
          return ['call-stage', 'leave-call'].filter(
            id => shown.querySelector(`[data-testid="${id}"]`) !== null
          )
        })
      const setPopOutCalls = async (on: boolean): Promise<void> => {
        await screen.getByTestId('open-settings').click()
        await screen.getByTestId('open-appearance').click()
        const toggle = screen.getByRole('switch', {
          name: 'Pop calls out into a window'
        })
        await expect(toggle).toBeVisible({ timeout: 30_000 })
        if ((await toggle.isChecked()) !== on) await toggle.click()
        if (on) await expect(toggle).toBeChecked()
        else await expect(toggle).not.toBeChecked()
      }

      const stamp = String(Date.now())
      const roomId = await createRoom(`Auto pop out ${stamp}`, 'Hello')
      await signedIn(fixtures)
      const hasWindow = await browser.evaluate(
        () => 'documentPictureInPicture' in window
      )
      if (!hasWindow) {
        // A browser without the window: the switch could do nothing, so it
        // is not offered, and the call stays in its room
        await screen.getByTestId('open-settings').click()
        await screen.getByTestId('open-appearance').click()
        await expect(screen.getByTestId('markdown-preview-off')).toBeAttached({
          timeout: 30_000
        })
        await expect(
          screen.getByRole('switch', { name: 'Pop calls out into a window' })
        ).toHaveCount(0)
        return
      }
      await setPopOutCalls(true)

      // The click of « Start a call »: the call in its window, at once
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      await expect
        .poll(popped, { timeout: 60_000 })
        .toEqual(['call-stage', 'leave-call'])
      // Drawn once: the page says the call is out, with its way back
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      await expect(screen.getByTestId('call-popped-out')).toBeVisible()
      await expect(screen.getByTestId('composer')).toBeVisible()

      // Brought back from the page: the call goes on in its room
      await screen.getByTestId('call-bring-back').click()
      await expect.poll(popped, { timeout: 15_000 }).toBeNull()
      await expect(screen.getByTestId('call-stage')).toBeVisible()
      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)

      // Off again: the next call stays in its room
      await setPopOutCalls(false)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      expect(await popped()).toBeNull()
      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    }
  )

  test(
    'the room list brought back during a call folds again for the next call (D591)',
    { timeout: 300_000 },
    async fixtures => {
      const { app, screen } = fixtures
      const stamp = String(Date.now())
      const firstName = `Fold first ${stamp}`
      const firstId = await createRoom(firstName, 'First call')
      const secondName = `Fold second ${stamp}`
      await createRoom(secondName, 'Second call')
      await signedIn(fixtures)
      await app.open(`/rooms/${encodeURIComponent(firstId)}`)

      // The call starts: the list folds by itself; she brings it back
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      await expect(screen.getByTestId('room-list')).toBeHidden()
      await screen.getByTestId('fold-list').click()
      await expect(screen.getByTestId('room-list')).toBeVisible()
      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      await expect(screen.getByTestId('room-list')).toBeVisible()

      // A new call in the same room, without a reload (it would forget the
      // choice): the list folds again; she brings it back once more
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      await expect(screen.getByTestId('room-list')).toBeHidden()
      await screen.getByTestId('fold-list').click()
      await expect(screen.getByTestId('room-list')).toBeVisible()
      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      await expect(screen.getByTestId('room-list')).toBeVisible()

      // Another call, in another room opened by the list: it folds again
      await openRoom(fixtures, secondName)
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      await expect(screen.getByTestId('room-list')).toBeHidden()

      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    }
  )

  test(
    'two people hold a call: each sees the other, and Bob is heard',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Call ${stamp}`, 'Call me when you can')
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        await signedIn(fixtures)
        // Bob started the call of a group: everyone of the room is rung
        // (MSC4075), Alice too, wherever she is in the app
        await expect(screen.getByTestId('incoming-call')).toBeVisible({
          timeout: 30_000
        })
        // A dialog in the middle of the screen: who calls, where, answer or
        // decline (D134)
        await expect(screen.getByTestId('incoming-call')).toContainText(
          `is calling you in Call ${stamp}`
        )
        await expect(screen.getByTestId('incoming-call')).toContainText(/bob/i)
        await expect(screen.getByTestId('answer-call')).toBeVisible()
        // A small dialog in a narrow window too (split screen), never the
        // whole width
        await browser.setViewport({ width: 700, height: 720 })
        const invite = await screen
          .getByTestId('incoming-call-card')
          .boundingBox()
        expect(invite?.width).toBeLessThan(500)
        await browser.setViewport({ width: 1280, height: 720 })
        // It rings as a phone, every two seconds, once the browser lets the
        // page play: after a first click on it (D108)
        await notesPlayed(browser)
        await screen
          .getByTestId('incoming-call')
          .getByText(`is calling you in Call ${stamp}`)
          .click()
        await expect
          .poll(() => notesPlayed(browser), { timeout: 10_000 })
          .toBeGreaterThan(0)
        // Declined, it stays quiet while the call lasts, reload included
        await declineRing(screen)
        const rung = await notesPlayed(browser)
        await new Promise(resolve => setTimeout(resolve, 3_000))
        expect(await notesPlayed(browser)).toBe(rung)
        await app.open(`/rooms/${encodeURIComponent(roomId)}`)

        // The call goes on: the button says how many are in it
        const start = screen.getByTestId('start-call')
        await expect(start).toHaveAttribute(
          'aria-label',
          /Join the call \(1 /,
          { timeout: 30_000 }
        )
        await expect(screen.getByTestId('incoming-call')).toHaveCount(0)
        // A green banner under the header says a call goes on without her
        await expect(screen.getByTestId('ongoing-call')).toContainText(
          'A call is going on, 1 person'
        )
        await start.click()
        await screen.getByTestId('join-call').click()

        await expect(screen.getByTestId('ongoing-call')).toHaveCount(0)
        await expect(screen.getByTestId('call-tile')).toHaveCount(2, {
          timeout: 30_000
        })
        // In the call, the one declined earlier never rings again
        await expect(screen.getByTestId('incoming-call')).toHaveCount(0)
        await expect
          .poll(() => bobVideoDecodes(browser), { timeout: 30_000 })
          .toBe(true)
        // The others are never flipped (D309: only the own camera is)
        await expect(
          // One selector: the runner has no chained locator
          browser.locator('[data-testid="call-tile"]:has-text("bob") video')
        ).toHaveAttribute('data-mirrored', 'false')
        await expect
          .poll(() => soundFlows(browser), { timeout: 30_000 })
          .toBe(true)
        // And Bob sees Alice arrive
        await expect.poll(() => bob.tiles(), { timeout: 30_000 }).toBe(2)

        // The call comes first: the room list folds by itself, the
        // conversation goes to a column on the right of the call
        await expect(screen.getByTestId('room-list')).toBeHidden()
        const widthOf = async (testId: string): Promise<number> =>
          (await screen.getByTestId(testId).boundingBox())?.width ?? 0
        expect(await widthOf('call-stage')).toBeGreaterThan(
          2 * (await widthOf('call-conversation'))
        )
        await expect(screen.getByTestId('composer')).toBeVisible()
        // The tiles take the largest size at which they all fit: nothing to
        // scroll, and wider than the old row of 280 px
        await expect
          .poll(() =>
            browser.evaluate(() => {
              const grid = document.querySelector('[data-testid="call-grid"]')
              return {
                fits:
                  !!grid &&
                  grid.scrollHeight <= grid.clientHeight &&
                  grid.scrollWidth <= grid.clientWidth,
                wide: (grid?.firstElementChild?.clientWidth ?? 0) > 280,
                // Sized from the measure of the grid, never the base rule
                // of a call above the conversation
                measured:
                  !!grid?.firstElementChild &&
                  getComputedStyle(grid.firstElementChild).flexGrow === '0'
              }
            })
          )
          .toEqual({ fits: true, wide: true, measured: true })
        // A shared screen takes the stage, all its width, the people a row
        // under it
        await screen.getByTestId('call-share').click()
        await expect(screen.getByTestId('call-tile')).toHaveCount(3, {
          timeout: 30_000
        })
        await expect
          .poll(() =>
            browser.evaluate(() => {
              const gridWidth =
                document.querySelector('[data-testid="call-grid"]')
                  ?.clientWidth ?? 0
              const [stage, ...people] = [
                ...document.querySelectorAll('[data-testid="call-tile"]')
              ].map(tile => ({
                isStage: tile.hasAttribute('data-stage'),
                box: tile.getBoundingClientRect()
              }))
              return (
                !!stage?.isStage &&
                stage.box.width >= gridWidth - 1 &&
                people.every(person => person.box.top >= stage.box.bottom)
              )
            })
          )
          .toBe(true)
        await screen.getByTestId('call-share').click()
        await expect(screen.getByTestId('call-tile')).toHaveCount(2, {
          timeout: 30_000
        })
        // The list comes back on demand, and goes again
        await screen.getByTestId('fold-list').click()
        await expect(screen.getByTestId('room-list')).toBeVisible()
        // Bob's microphone plays a tone: he speaks, again and again. That
        // redraws the call, never the list beside it. Its search field shows
        // it: each drawing of the list writes on that field
        await expect(screen.getByTestId('sidebar-search')).toBeVisible()
        const changes = await browser.evaluate(
          () =>
            new Promise<{ list: number; call: number }>(resolve => {
              const counts = { list: 0, call: 0 }
              const watch = (
                testId: string,
                key: keyof typeof counts
              ): MutationObserver => {
                const observer = new MutationObserver(records => {
                  counts[key] += records.length
                })
                observer.observe(
                  document.querySelector(`[data-testid="${testId}"]`) ??
                    document,
                  { subtree: true, attributes: true }
                )
                return observer
              }
              const watching = [
                watch('sidebar-search', 'list'),
                watch('call-grid', 'call')
              ]
              setTimeout(() => {
                watching.forEach(observer => {
                  observer.disconnect()
                })
                resolve(counts)
              }, 8_000)
            })
        )
        expect(changes.call).toBeGreaterThan(0)
        expect(changes.list).toBe(0)
        await screen.getByTestId('fold-list').click()
        await expect(screen.getByTestId('room-list')).toBeHidden()

        // The join asked for the microphone (the screen before the call has
        // it on, the call view asks for nothing): it is on, and answers at
        // once, said by its state and its label
        const microphone = screen.getByTestId('call-microphone')
        await expect(microphone).toHaveAttribute('aria-pressed', 'true', {
          timeout: 15_000
        })
        // A toggle: its name stays, its state is aria-pressed
        await expect(microphone).toHaveAttribute('aria-label', 'Microphone')
        await microphone.click()
        await expect(microphone).toHaveAttribute('aria-pressed', 'false', {
          timeout: 15_000
        })
        await microphone.click()
        await expect(microphone).toHaveAttribute('aria-pressed', 'true', {
          timeout: 15_000
        })
        // The arrow of the microphone lists the devices, the one in use
        // checked; another one takes over at once, the call goes on
        await screen.getByTestId('call-microphone-menu').click()
        const inputs = screen.getByTestId('call-device-audioinput')
        await expect(inputs).toHaveCount(2, { timeout: 15_000 })
        await expect(inputs.first()).toHaveAttribute('aria-checked', 'true')
        await expect(inputs.last()).toHaveAttribute('aria-checked', 'false')
        await expectNoAxeViolations(browser)
        await inputs.last().click()
        await expect(microphone).toHaveAttribute('aria-pressed', 'true')
        await expect(screen.getByTestId('call-error')).toHaveCount(0)
        // The check follows once the track has restarted on the new device
        await browser.evaluate(
          () => new Promise(resolve => setTimeout(resolve, 1_000))
        )
        await screen.getByTestId('call-microphone-menu').click()
        await expect(inputs.last()).toHaveAttribute('aria-checked', 'true', {
          timeout: 15_000
        })
        await browser.keyboard.press('Escape')
        // The call started with the camera on (the screen before the call
        // has it on by default): turned off first
        await screen.getByTestId('call-camera').click()
        await expect(screen.getByTestId('call-camera')).toHaveAttribute(
          'aria-pressed',
          'false',
          { timeout: 15_000 }
        )
        // A camera the browser refuses: said, never silent, and still off
        await browser.evaluate(() => {
          navigator.mediaDevices.getUserMedia = () =>
            Promise.reject(new DOMException('Denied', 'NotAllowedError'))
        })
        await screen.getByTestId('call-camera').click()
        await expect(screen.getByTestId('call-error')).toContainText(
          'could not be opened',
          { timeout: 15_000 }
        )
        await expect(screen.getByTestId('call-camera')).toHaveAttribute(
          'aria-pressed',
          'false'
        )

        await expectNoAxeViolations(browser)

        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-stage')).toHaveCount(0)
        // After the call, the room list is back
        await expect(screen.getByTestId('room-list')).toBeVisible()
        // Bob stays: the call she left does not ring again, the banner
        // offers to join it again
        await expect(screen.getByTestId('ongoing-call')).toBeVisible({
          timeout: 30_000
        })
        await expect(screen.getByTestId('incoming-call')).toHaveCount(0)

        // The next call of this browser starts on the device picked, even
        // after a reload; the reload also brings the real getUserMedia back
        await fixtures.app.open(`/rooms/${encodeURIComponent(roomId)}`)
        await screen.getByTestId('start-call').click()
        await screen.getByTestId('join-call').click()
        await expect(screen.getByTestId('call-tile')).toHaveCount(2, {
          timeout: 30_000
        })
        await screen.getByTestId('call-microphone-menu').click()
        await expect(inputs.last()).toHaveAttribute('aria-checked', 'true', {
          timeout: 15_000
        })
        await browser.keyboard.press('Escape')
        await screen.getByTestId('leave-call').click()
      } finally {
        bob.stop()
      }
    }
  )

  test(
    'in a channel, Meet records the call, captions it, and shows the raised hands',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Meet ${stamp}`, 'Shall we record?')
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        await aliceJoins(fixtures, roomId, 1)
        // A channel is in the clear (D17): Meet reads the media
        await expect(screen.getByTestId('call-stage')).toHaveAttribute(
          'data-encrypted',
          'false'
        )

        // A raised hand: Meet marks the participant, everyone sees it
        await screen.getByTestId('call-hand').click()
        await expect(screen.getByTestId('call-hand')).toHaveAttribute(
          'aria-pressed',
          'true',
          { timeout: 30_000 }
        )
        // Bob sees the hand on Alice's tile (named by her id until her
        // profile is loaded)
        await expect
          .poll(() => bob.hands().some(name => name.includes('alice')), {
            timeout: 30_000
          })
          .toBe(true)
        await screen.getByTestId('call-hand').click()
        await expect.poll(() => bob.hands(), { timeout: 30_000 }).toEqual([])

        // The captions: Meet accepts them (no speech engine in this stack:
        // what they would show is tested apart)
        await screen.getByTestId('call-subtitles').click()
        await expect(screen.getByTestId('call-subtitles')).toHaveAttribute(
          'aria-pressed',
          'true',
          { timeout: 30_000 }
        )
        await expect(screen.getByTestId('call-error')).toHaveCount(0)

        // The recording: the badge comes from the call server, Bob sees it.
        // Meet v1.25 of the stack refuses it (403: the room belongs to the
        // service account of the side service, not to the member): then the
        // call says so and shows no badge, never a recording that is not
        await screen.getByTestId('call-record').click()
        await expect
          .poll(
            async () =>
              (await screen.getByTestId('call-recording').count()) +
              (await screen.getByTestId('call-error').count()),
            { timeout: 60_000 }
          )
          .toBeGreaterThan(0)
        const isRecorded =
          (await screen.getByTestId('call-recording').count()) > 0
        if (isRecorded) {
          await expect
            .poll(() => bob.recording(), { timeout: 60_000 })
            .toBe(true)
        } else {
          await expect(screen.getByTestId('call-error')).toBeVisible()
          await expect(screen.getByTestId('call-record')).toHaveAttribute(
            'aria-pressed',
            'false'
          )
          expect(bob.recording()).toBe(false)
        }

        // The call screen passes axe with every control of Meet
        await expectNoAxeViolations(browser)

        if (isRecorded) {
          await screen.getByTestId('call-record').click()
          await expect(screen.getByTestId('call-recording')).toHaveCount(0, {
            timeout: 60_000
          })
          await expect
            .poll(() => bob.recording(), { timeout: 60_000 })
            .toBe(false)
        }

        // The transcription: a recording in its own mode of Meet (D572),
        // which Meet may refuse as it does the recording above
        await screen.getByTestId('call-transcription').click()
        await expect
          .poll(
            async () =>
              (await screen.getByTestId('call-recording').count()) +
              (await screen.getByTestId('call-error').count()),
            { timeout: 60_000 }
          )
          .toBeGreaterThan(0)
        if ((await screen.getByTestId('call-recording').count()) > 0) {
          await expect(
            screen.getByTestId('call-transcription')
          ).toHaveAttribute('aria-pressed', 'true')
          // One recording in a room: the other waits, in its place
          await expect(screen.getByTestId('call-record')).toHaveAttribute(
            'aria-disabled',
            'true'
          )
          await screen.getByTestId('call-transcription').click()
          await expect(screen.getByTestId('call-recording')).toHaveCount(0, {
            timeout: 60_000
          })
        } else {
          await expect(
            screen.getByTestId('call-transcription')
          ).toHaveAttribute('aria-pressed', 'false')
        }

        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      } finally {
        bob.stop()
      }
    }
  )

  test(
    'a call in an encrypted room is encrypted, and Meet offers only the hand',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Private ${stamp}`, 'Just us', [], {
        encrypted: true
      })
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        // No ring expected here: Alice's device may be newer than the ring,
        // which came encrypted for the devices of its time; a real direct
        // room (m.direct) rings by its membership instead
        await aliceJoins(fixtures, roomId, 1, 2, { ring: false })
        await expect.poll(() => bob.tiles(), { timeout: 30_000 }).toBe(2)

        // Bob's media is decrypted with the key MatrixRTC shared for his
        // device (the identity ToM and Meet minted): frames of his camera
        // are decoded, his sound flows. With a wrong key, neither would
        await expect
          .poll(() => bobVideoDecodes(browser), { timeout: 30_000 })
          .toBe(true)
        await expect
          .poll(() => soundFlows(browser), { timeout: 30_000 })
          .toBe(true)

        // The media is end-to-end encrypted: Meet cannot read it (D430), it
        // only marks the raised hands
        await expect(screen.getByTestId('call-stage')).toHaveAttribute(
          'data-encrypted',
          'true'
        )
        await expect(screen.getByTestId('call-record')).toHaveCount(0)
        await expect(screen.getByTestId('call-transcription')).toHaveCount(0)
        await expect(screen.getByTestId('call-hand')).toBeVisible()
        await expect(screen.getByTestId('call-microphone')).toBeVisible()

        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      } finally {
        bob.stop()
      }
    }
  )

  test(
    'the Video tile of the info of a channel opens the screen before the call',
    { timeout: 120_000 },
    async fixtures => {
      const { app, screen } = fixtures
      const roomId = await createRoom(
        `Info video ${String(Date.now())}`,
        'Call from the info',
        []
      )
      await signedIn(fixtures)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await declineRing(screen, false)
      await screen.getByTestId('pane-title-button').click({ timeout: 30_000 })
      await screen.getByTestId('info-panel').getByTestId('info-video').click()
      await expect(screen.getByTestId('join-call')).toBeVisible({
        timeout: 30_000
      })
      // The header of a channel has its button too, left of the search (D315)
      await expect(screen.getByTestId('start-call')).toHaveCount(1)
    }
  )

  test(
    'the camera of the header is the size of the search beside it',
    { timeout: 120_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const roomId = await createRoom(
        `Header icons ${String(Date.now())}`,
        'Camera beside the search',
        []
      )
      await signedIn(fixtures)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await declineRing(screen, false)
      await expect(screen.getByTestId('start-call')).toBeVisible({
        timeout: 30_000
      })
      await expect(screen.getByTestId('header-search')).toBeVisible()
      const sizes = await browser.evaluate(() =>
        ['start-call', 'header-search'].map(testId => {
          const box = document
            .querySelector(`[data-testid="${testId}"] svg`)
            ?.getBoundingClientRect()
          return { width: box?.width ?? 0, height: box?.height ?? 0 }
        })
      )
      expect(sizes[0].width).toBeGreaterThan(0)
      expect(sizes[0]).toEqual(sizes[1])
    }
  )

  test(
    'one person from two devices stays in the call twice',
    { timeout: 300_000 },
    async fixtures => {
      const { app, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Devices ${stamp}`, 'From two devices')
      const laptop = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      const phone = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        // Two devices, one person: the button counts people, the grid devices
        await aliceJoins(fixtures, roomId, 1, 3)
        // Nobody is thrown out for the other device of the same person
        await new Promise(resolve => setTimeout(resolve, 5_000))
        expect(laptop.tiles()).toBe(3)
        expect(phone.tiles()).toBe(3)

        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      } finally {
        laptop.stop()
        phone.stop()
      }
    }
  )
  test(
    'leaving a call while the other stays does not ring the one who left',
    { timeout: 300_000 },
    async fixtures => {
      const { app, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Leaver ${stamp}`, 'Stay a while')
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        await aliceJoins(fixtures, roomId, 1)
        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-stage')).toHaveCount(0)
        // Bob stays in the call: it does not ring Alice again
        await new Promise(resolve => setTimeout(resolve, 6_000))
        await expect(screen.getByTestId('incoming-call')).toHaveCount(0)
        expect(bob.tiles()).toBeGreaterThan(0)
      } finally {
        bob.stop()
      }
    }
  )

  test(
    'the chat of a call in a channel goes to a thread of the channel (D105)',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Standup ${stamp}`, 'Standup at ten')
      await signedIn(fixtures)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      // Alice starts the call: no one in it yet
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 30_000
      })
      // The column beside the call is the thread of the call
      const column = screen.getByTestId('call-conversation')
      const toggle = screen.getByTestId('call-thread-toggle')
      await expect(toggle).toHaveText('Show the channel', { timeout: 30_000 })
      await expect(column).toContainText('Meeting thread')
      const said = `Can you hear me ${stamp}`
      const composer = column.getByTestId('composer-input')
      await composer.fill(said)
      await composer.press('Enter')
      // The thread on show: the channel behind it holds the root and its card
      await expect(
        column
          .getByRole('log', {
            name: 'Replies of the thread. Arrows move from message to message.'
          })
          .getByTestId('message')
          .filter({ hasText: said })
      ).toBeVisible({ timeout: 30_000 })

      await expectNoAxeViolations(browser)

      // In the channel: the message that opens the thread, with its reply,
      // never the reply itself
      await toggle.click()
      await expect(toggle).toHaveText('Back to the meeting thread')
      const root = column
        .getByTestId('message')
        .filter({ hasText: 'Meeting started at' })
      await expect(root).toBeVisible({ timeout: 30_000 })
      // Its time is drawn from the event, in the clock of the reader
      await expect(root).toContainText(/Meeting started at \d{1,2}:\d{2}/)
      // Only the card of the thread quotes the reply
      const quoting = column
        .getByRole('log', {
          name: 'Messages. Arrows move from message to message.'
        })
        .getByTestId('message')
        .filter({ hasText: said })
      await expect(quoting).toHaveCount(1)
      await expect(quoting.getByTestId('thread-card')).toContainText(said)
      await toggle.click()
      await expect(toggle).toHaveText('Show the channel')

      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      // Without the call, the room shows the channel
      await expect(screen.getByTestId('call-thread-toggle')).toHaveCount(0)
    }
  )
  test(
    'a thread opened from the channel beside a call replaces that column, with a Back button (#962)',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Lunch ${stamp}`, 'Lunch plans', [
        'Pizza at noon'
      ])
      await signedIn(fixtures)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      const column = screen.getByTestId('call-conversation')
      const toggle = screen.getByTestId('call-thread-toggle')
      await expect(toggle).toHaveText('Show the channel', { timeout: 30_000 })
      await toggle.click()

      // A thread of the channel opens in the column, not in a window over it
      await column
        .getByTestId('message')
        .filter({ hasText: 'Lunch plans' })
        .getByTestId('thread-card')
        .click()
      await expect(screen.getByTestId('thread-panel')).toHaveCount(0)
      await expect(
        column
          .getByRole('log', {
            name: 'Replies of the thread. Arrows move from message to message.'
          })
          .getByTestId('message')
          .filter({ hasText: 'Pizza at noon' })
      ).toBeVisible({ timeout: 30_000 })
      await expectNoAxeViolations(browser)

      // Back returns to the channel
      await column.getByRole('button', { name: 'Back', exact: true }).click()
      await expect(
        column
          .getByRole('log', {
            name: 'Messages. Arrows move from message to message.'
          })
          .getByTestId('message')
          .filter({ hasText: 'Lunch plans' })
      ).toBeVisible()
      await expect(
        column.getByRole('button', { name: 'Back', exact: true })
      ).toHaveCount(0)

      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    }
  )
  test(
    'typing in the thread of a call reads no history of the channel put away behind it',
    { timeout: 300_000 },
    async fixtures => {
      const { app, screen } = fixtures
      const stamp = String(Date.now())
      // More messages than an open room mounts (D628): older ones to read
      const roomId = await createRoomWithOldMessage(
        `Typing ${stamp}`,
        'The oldest message',
        120
      )
      await signedIn(fixtures)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      // The first timeline of the page; found by test id even when put away
      const channel = screen
        .getByTestId('timeline')
        .first()
        .getByTestId('message')
      await expect(channel.first()).toBeVisible({ timeout: 30_000 })
      await startCall(fixtures)
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-thread-toggle')).toHaveText(
        'Show the channel',
        { timeout: 30_000 }
      )
      // Time for the root of the thread to come into the channel
      await new Promise(resolve => setTimeout(resolve, 3_000))
      const mounted = await channel.count()

      // Each space used to read a page of the channel
      const composer = screen
        .getByTestId('call-conversation')
        .getByTestId('composer-input')
      await composer.click()
      await composer.pressSequentially('a b c d e', { delay: 200 })
      await new Promise(resolve => setTimeout(resolve, 3_000))
      expect(await channel.count()).toBe(mounted)

      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    }
  )
  test(
    'a member who may not post is not offered to start a call',
    { timeout: 120_000 },
    async fixtures => {
      const { app, screen } = fixtures
      const roomId = await bobRoomAliceReadOnly(
        `Read only call ${String(Date.now())}`,
        'Announcements only'
      )
      await signedIn(fixtures)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)

      // Starting a call sends the message that opens its thread (D105)
      await expect(screen.getByTestId('cannot-post')).toBeVisible({
        timeout: 30_000
      })
      await expect(screen.getByTestId('start-call')).toHaveCount(0)
    }
  )
  // Emil skills audit (break-ui report E #9), asked by Clément, 2026-11-09:
  // a name of 200 characters, one word of 120 letters first, stays on its
  // tile, on one line cut by an ellipsis, never over the video (D632)
  test(
    'a 200-character name stays on its call tile, on one line, cut by an ellipsis',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const stamp = String(Date.now())
      const name = `${UNBREAKABLE} ${LONG_NAME}`.slice(0, 200)
      const caller = await registerPerson('longtile', name)
      const roomId = await aliceRoomWith(`Long tile ${stamp}`, [caller])
      // registerPerson gives every account the password of bob
      const localpart = caller.userId.slice(1, caller.userId.indexOf(':'))
      const other = await bobJoinsTheCall(app.baseUrl ?? '', roomId, localpart)
      try {
        await aliceJoins(fixtures, roomId, 1)
        await expect(
          screen
            .getByTestId('call-tile')
            .filter({ hasText: UNBREAKABLE.slice(0, 40) })
        ).toBeVisible({ timeout: 30_000 })

        const label = await browser.evaluate(
          (start: string) => {
            const tile = Array.from(
              document.querySelectorAll('[data-testid="call-tile"]')
            ).find(element => (element.textContent ?? '').includes(start))
            if (!tile) return null
            // The deepest element that holds the name: the label of the tile
            const holder = Array.from(tile.querySelectorAll('*'))
              .filter(element => (element.textContent ?? '').includes(start))
              .pop()
            if (!holder) return null
            const box = tile.getBoundingClientRect()
            const outside: string[] = []
            for (
              let at: Element | null = holder;
              at && at !== tile;
              at = at.parentElement
            ) {
              const rect = at.getBoundingClientRect()
              if (rect.left < box.left - 1 || rect.right > box.right + 1)
                outside.push(
                  `${at.tagName} ${String(rect.left)}–${String(rect.right)}`
                )
            }
            const style = getComputedStyle(holder)
            const lineHeight =
              parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5
            return {
              outside,
              lines: holder.getBoundingClientRect().height / lineHeight,
              textOverflow: style.textOverflow
            }
          },
          UNBREAKABLE.slice(0, 40)
        )

        expect(label).not.toBeNull()
        expect(label?.outside).toEqual([])
        expect(label?.lines ?? 99).toBeLessThanOrEqual(1.5)
        expect(label?.textOverflow).toBe('ellipsis')
      } finally {
        other.stop()
      }
      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
    }
  )
  test(
    'inside Twake Space, the call covers its whole page while it lasts',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Framed call ${stamp}`, 'Call from space')
      // A Twake Space that greets the frame on its load and when it says ready, and grows it as asked (D47)
      await browser.route('**/twake-space-e2e/call', route =>
        route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: `<!doctype html><html lang="en"><title>Twake Space</title>
<script>
const hello = target => target.postMessage({ type: 'twake-embed:hello' }, location.origin)
addEventListener('message', event => {
  if (event.origin === location.origin && event.data?.type === 'twake-embed:ready' && event.source) hello(event.source)
})
</script>
<body style="margin:0"><main><h1>Space</h1>
<iframe title="Chat" style="border:0;width:50vw;height:50vh"
  sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-downloads"
  allow="clipboard-read; clipboard-write; camera; microphone; display-capture"
  onload="hello(this.contentWindow)"
  src="/embed/rooms/${encodeURIComponent(roomId)}?call=start"></iframe></main>
<script>
addEventListener('message', event => {
  if (event.data?.type !== 'twake-embed:fill-page') return
  const frame = document.querySelector('iframe')
  frame.dataset.fullscreen = String(event.data.fill)
  frame.style.cssText = event.data.fill
    ? 'border:0;position:fixed;inset:0;width:100vw;height:100vh'
    : 'border:0;width:50vw;height:50vh'
})
</script></body></html>`
        })
      )
      await signedIn(fixtures)
      await app.open('/twake-space-e2e/call')
      const frame = browser.locator('iframe[title="Chat"]')
      const chat = browser.frameLocator('iframe[title="Chat"]')
      // Twake Space starts the call with its own button (?call=start): the
      // frame shows the side pane button alone (D119)
      await expect(chat.getByTestId('join-call')).toBeVisible({
        timeout: 30_000
      })
      await expect(chat.getByTestId('start-call')).toHaveCount(0)
      await expect(chat.getByTestId('header-favourite')).toHaveCount(0)
      await expect(chat.getByTestId('info-toggle')).toBeVisible()
      await chat.getByTestId('join-call').click()
      await expect(chat.getByTestId('call-stage')).toBeVisible({
        timeout: 30_000
      })
      await expect(frame).toHaveAttribute('data-fullscreen', 'true')
      // The toggle of the call thread clears the floating side pane button
      const toggle = chat.getByTestId('call-thread-toggle')
      await expect(toggle).toBeVisible({ timeout: 30_000 })
      const a = await toggle.boundingBox()
      const b = await chat.getByTestId('info-toggle').boundingBox()
      expect(a && b && (a.x + a.width <= b.x || b.x + b.width <= a.x)).toBe(
        true
      )

      await chat.getByTestId('leave-call').click()
      await expect(chat.getByTestId('call-stage')).toHaveCount(0)
      await expect(frame).toHaveAttribute('data-fullscreen', 'false')
    }
  )
  test(
    'Twake Space starts a call in a small window, the call alone until it grows',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Meeting ${stamp}`, 'Instant meeting')
      // A Twake Space that boots the frame on `?call=start` and draws the
      // call in a window of 400 by 300 (ADR 012 of Twake Space)
      await browser.route('**/twake-space-e2e/meeting', route =>
        route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: `<!doctype html><html lang="en"><title>Twake Space</title>
<script>
const hello = target => target.postMessage({ type: 'twake-embed:hello' }, location.origin)
addEventListener('message', event => {
  if (event.origin === location.origin && event.data?.type === 'twake-embed:ready' && event.source) hello(event.source)
})
</script>
<body style="margin:0"><main><h1>Space</h1>
<iframe title="Chat" style="border:0;width:50vw;height:50vh"
  sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-downloads"
  allow="clipboard-read; clipboard-write; camera; microphone; display-capture"
  onload="hello(this.contentWindow)"
  src="/embed/rooms/${encodeURIComponent(roomId)}?call=start"></iframe></main>
<script>
addEventListener('message', event => {
  if (event.data?.type !== 'twake-embed:fill-page') return
  document.querySelector('iframe').style.cssText = event.data.fill
    ? 'border:0;position:fixed;right:16px;bottom:16px;width:400px;height:300px'
    : 'border:0;width:50vw;height:50vh'
})
</script></body></html>`
        })
      )
      await signedIn(fixtures)
      await app.open('/twake-space-e2e/meeting')
      const chat = browser.frameLocator('iframe[title="Chat"]')
      const frameSearch = (): Promise<string> =>
        browser.evaluate(
          () =>
            document.querySelector('iframe')?.contentWindow?.location.search ??
            ''
        )

      // Asked on boot: the screen before the call, never the call itself
      await expect(chat.getByTestId('join-call')).toBeVisible({
        timeout: 30_000
      })
      expect(await frameSearch()).toBe('')
      await chat.getByTestId('join-call').click()
      await expect(chat.getByTestId('call-stage')).toBeVisible({
        timeout: 30_000
      })
      // The window is small: the call alone, its controls at hand
      await expect(chat.getByTestId('call-conversation')).toBeHidden()
      const controlsFit = await browser.evaluate(() => {
        const window = document.querySelector('iframe')?.contentWindow
        const box = window?.document
          .querySelector('[data-testid="leave-call"]')
          ?.getBoundingClientRect()
        return (
          window !== undefined &&
          window !== null &&
          box !== undefined &&
          box.right <= window.innerWidth &&
          box.bottom <= window.innerHeight
        )
      })
      expect(controlsFit).toBe(true)

      // Maximized: the call and the conversation side by side
      await browser.evaluate(() => {
        const frame = document.querySelector('iframe')
        if (frame)
          frame.style.cssText =
            'border:0;position:fixed;inset:0;width:100vw;height:100vh'
      })
      await expect(chat.getByTestId('call-conversation')).toBeVisible()

      await chat.getByTestId('leave-call').click()
      await expect(chat.getByTestId('call-stage')).toHaveCount(0)
      // Asked again while the room shows: the same screen. Until the client,
      // in the shared worker, knows the user left (D19), the ask is dropped
      await expect
        .poll(
          () =>
            browser.evaluate(id => {
              const frame = document.querySelector('iframe')
              if (
                frame?.contentDocument?.querySelector(
                  '[data-testid="join-call"]'
                )
              )
                return true
              frame?.contentWindow?.postMessage(
                {
                  type: 'twake-embed:navigate',
                  resourceId: id,
                  path: '?call=start'
                },
                location.origin
              )
              return false
            }, roomId),
          { timeout: 30_000 }
        )
        .toBe(true)
      expect(await frameSearch()).toBe('')
      await chat.getByRole('button', { name: 'Close' }).click()
    }
  )
  // The user in a call in one tab opens the same room in another tab of the
  // browser (D110 updated by D144: a page under /embed/ keeps its one room,
  // the room of the call opens in a tab of Chat). The call stays in the first
  // tab; the second says so and rings for nothing.
  test(
    'in a call in one tab, the same call is not joined again from another tab',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser, screen } = fixtures
      const stamp = String(Date.now())
      const roomId = await createRoom(`Two tabs ${stamp}`, 'Call me')
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        await aliceJoins(fixtures, roomId, 1)
        // The second tab of the same browser shares the session
        await browser.evaluate(id => {
          ;(window as unknown as { callTab?: Window | null }).callTab =
            window.open(`/rooms/${encodeURIComponent(id)}`, '_blank')
        }, roomId)
        const pressed = (testId: string): Promise<boolean | null> =>
          browser.evaluate(id => {
            const tab = (window as unknown as { callTab?: Window | null })
              .callTab
            const button = tab?.document.querySelector<HTMLElement>(
              `[data-testid="${id}"]`
            )
            button?.click()
            return button ? true : null
          }, testId)
        // The call goes on in the second tab too: Alice can ask to join it
        await expect
          .poll(() => pressed('start-call'), { timeout: 60_000 })
          .toBe(true)
        await expect
          .poll(() => pressed('join-call'), { timeout: 30_000 })
          .toBe(true)
        // Refused with words (an error toast over the screen before the
        // call), never a second Alice in the call
        await expect
          .poll(
            () =>
              browser.evaluate(
                () =>
                  (window as unknown as { callTab?: Window | null }).callTab
                    ?.document.body.textContent ?? null
              ),
            { timeout: 30_000 }
          )
          .toContain('You are already in this call in another tab')
        // The first tab stays in the call, with Bob, and Bob sees one Alice
        await expect(screen.getByTestId('call-stage')).toBeVisible()
        await expect(screen.getByTestId('call-tile')).toHaveCount(2)
        await new Promise(resolve => setTimeout(resolve, 3_000))
        await expect.poll(() => bob.tiles()).toBe(2)
        await expect(screen.getByTestId('incoming-call')).toHaveCount(0)

        await expectNoAxeViolations(browser)
        await browser.evaluate(() => {
          ;(window as unknown as { callTab?: Window | null }).callTab?.close()
        })
        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      } finally {
        bob.stop()
      }
    }
  )
  // Last: Bob leaves without a word, and his call rings on for a while
  test(
    'inside Twake Space, a call of another room rings, and is answered in place (D110)',
    { timeout: 300_000 },
    async fixtures => {
      const { app, browser } = fixtures
      const stamp = String(Date.now())
      const shownId = await createRoom(`Space room ${stamp}`, 'Shown in Space')
      const callingId = await createRoom(`Other room ${stamp}`, 'Bob calls')
      // In a space of its own: the notification names it, for Space to open
      const callingSpaceId = await putInSpace(`Other space ${stamp}`, callingId)
      // A Twake Space that grows the frame as asked (D47)
      await browser.route('**/twake-space-e2e/ring', route =>
        route.fulfill({
          status: 200,
          contentType: 'text/html',
          body: `<!doctype html><html lang="en"><title>Twake Space</title>
<script>
const hello = target => target.postMessage({ type: 'twake-embed:hello' }, location.origin)
addEventListener('message', event => {
  if (event.origin === location.origin && event.data?.type === 'twake-embed:ready' && event.source) hello(event.source)
})
</script>
<body style="margin:0"><main><h1>Space</h1>
<iframe title="Chat" style="border:0;width:50vw;height:50vh"
  sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-downloads"
  allow="clipboard-read; clipboard-write; camera; microphone; display-capture; autoplay"
  onload="hello(this.contentWindow)"
  src="/embed/rooms/${encodeURIComponent(shownId)}"></iframe>
<iframe title="Chat of another space" style="border:0;width:40vw;height:40vh"
  sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-downloads"
  onload="hello(this.contentWindow)"
  src="/embed/rooms/${encodeURIComponent(shownId)}"></iframe></main>
<script>
// The notifications it shows for Chat (D114), written on the page
addEventListener('message', event => {
  if (event.data?.type === 'twake-embed:notification') {
    document.body.dataset.notification = event.data.title + ' - ' + event.data.body
    document.body.dataset.resource = event.data.resourceId ?? ''
  }
  if (event.data?.type === 'twake-embed:notification-close')
    document.body.dataset.notification = ''
})
addEventListener('message', event => {
  if (event.data?.type !== 'twake-embed:fill-page') return
  const frame = document.querySelector('iframe')
  frame.dataset.fullscreen = String(event.data.fill)
  frame.style.cssText = event.data.fill
    ? 'border:0;position:fixed;inset:0;width:100vw;height:100vh'
    : 'border:0;width:50vw;height:50vh'
})
</script></body></html>`
        })
      )
      await signedIn(fixtures)
      await app.open('/twake-space-e2e/ring')
      const frame = browser.locator('iframe[title="Chat"]')
      const chat = browser.frameLocator('iframe[title="Chat"]')
      // The tab of another space keeps its own frame of Chat
      const other = browser.frameLocator(
        'iframe[title="Chat of another space"]'
      )
      await expect(chat.getByTestId('timeline')).toBeVisible({
        timeout: 30_000
      })
      await expect(other.getByTestId('timeline')).toBeVisible({
        timeout: 30_000
      })
      // The user works elsewhere in Space: the frame has not the focus
      await browser.locator('h1').click()
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', callingId)
      try {
        // The call of another room rings in the frame, over the page of Space
        await expect(chat.getByTestId('incoming-call')).toContainText(
          `is calling you in Other room ${stamp}`,
          { timeout: 30_000 }
        )
        await expect(frame).toHaveAttribute('data-fullscreen', 'true')
        // The notification of the system comes from Space: the browser
        // refuses it to a frame of another origin (D114)
        await expect(browser.locator('body')).toHaveAttribute(
          'data-notification',
          new RegExp(`^.*bob.* - is calling you in Other room ${stamp}$`, 'i')
        )
        // Its space, which Space opens on a click (D114)
        await expect(browser.locator('body')).toHaveAttribute(
          'data-resource',
          callingSpaceId
        )

        await expect(other.getByTestId('incoming-call')).toBeVisible()

        // Answered in place: the frame keeps its address and shows the room
        // of the call, its conversation beside the call
        await chat.getByTestId('answer-call').click()
        // Every other frame goes quiet at once, before the call connects
        await expect(other.getByTestId('incoming-call')).toHaveCount(0, {
          timeout: 2_000
        })
        await expect(chat.getByTestId('call-stage')).toBeVisible({
          timeout: 30_000
        })
        await expect(chat.getByTestId('embed-call')).toHaveCount(0)
        // The thread Bob opened when he started the call (D105), under the
        // name of its room: Space names the room of the frame (D195)
        await expect(chat.getByTestId('call-conversation')).toContainText(
          'Meeting started at',
          { timeout: 30_000 }
        )
        await expect(chat.getByTestId('pane-header')).toContainText(
          `Other room ${stamp}`
        )
        // Its channel a press away
        await chat.getByTestId('call-thread-toggle').click()
        await expect(chat.getByTestId('call-conversation')).toContainText(
          'Bob calls'
        )
        expect(
          await browser.evaluate(
            () =>
              document.querySelector('iframe')?.contentWindow?.location
                .pathname ?? ''
          )
        ).toBe(`/embed/rooms/${encodeURIComponent(shownId)}`)
        await expect(frame).toHaveAttribute('data-fullscreen', 'true')
        // In the call, no frame rings for it again
        await new Promise(resolve => setTimeout(resolve, 3_000))
        await expect(other.getByTestId('incoming-call')).toHaveCount(0)
        // The call of another room is never joined again from the other
        // frame: a page under /embed/ keeps its one room, the room of the
        // call opens in a tab of Chat (D144) and the first frame stays in
        // the call. (« Already in this call in another tab » is the use
        // case of that tab, held by the integration spec of the calls.)
        await browser.evaluate(id => {
          const second = document.querySelector<HTMLIFrameElement>(
            'iframe[title="Chat of another space"]'
          )
          if (second) second.src = `/embed/rooms/${encodeURIComponent(id)}`
          return null
        }, callingId)
        await expect(other.getByTestId('pane-header')).toContainText(
          `Space room ${stamp}`,
          { timeout: 30_000 }
        )
        await expect(other.getByTestId('pane-header')).not.toContainText(
          `Other room ${stamp}`
        )
        await expect(chat.getByTestId('call-stage')).toBeVisible()
        // Two frames of the same room repeat its landmarks: Space shows one
        await browser.evaluate(() => {
          document
            .querySelector('iframe[title="Chat of another space"]')
            ?.remove()
          return null
        })
        // The ring is over: Space closes its notification
        await expect(browser.locator('body')).toHaveAttribute(
          'data-notification',
          ''
        )

        await chat.getByTestId('leave-call').click()
        await expect(chat.getByTestId('call-stage')).toHaveCount(0)
        await expect(frame).toHaveAttribute('data-fullscreen', 'false')
        // The room of the frame again
        await expect(chat.getByTestId('timeline')).toContainText(
          'Shown in Space',
          { timeout: 30_000 }
        )
      } finally {
        bob.stop()
      }
    }
  )
})
