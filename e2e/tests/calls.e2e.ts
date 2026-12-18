import { afterEach, describe, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { bobJoinsTheCall } from './callBob'
import { openRoom, signedIn, startCall, type Fixtures } from './flows'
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

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

async function declineRing(
  screen: Fixtures['screen'],
  expected = true
): Promise<void> {
  const dialog = screen.getByTestId('incoming-call')
  if (expected) await expect(dialog).toBeVisible({ timeout: 30_000 })
  else await dialog.waitFor({ timeout: 5_000 }).catch(() => undefined)
  for (let attempt = 0; attempt < 6; attempt += 1) {
    if (!(await dialog.isVisible().catch(() => false))) break
    await screen
      .getByTestId('decline-call')
      .click({ timeout: 2_000 })
      .catch(() => undefined)
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  await expect(dialog).toHaveCount(0)
}

async function aliceJoins(
  fixtures: Fixtures,
  roomId: string,
  people: number,
  tiles = people + 1,
  options: { ring?: boolean } = {}
): Promise<void> {
  const { app, screen } = fixtures
  await signedIn(fixtures)
  const rings = options.ring !== false
  if (rings) {
    await expect(screen.getByTestId('incoming-call')).toBeVisible({
      timeout: 30_000
    })
  }
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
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
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const callName = `Window call ${stamp}`
      const roomId = await createRoom(callName, 'Hello')
      const otherName = `Window other ${stamp}`
      await createRoom(otherName, 'Elsewhere')
      await signedIn({ app, browser, screen })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await startCall({ screen })
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      await expect(screen.getByTestId('call-window')).toHaveCount(0)

      await screen.getByTestId('call-detach').click()
      await expect(screen.getByTestId('call-window')).toBeVisible()
      await expect(screen.getByTestId('composer')).toBeVisible()

      await screen.getByTestId('call-window-menu').click()
      await screen.getByTestId('call-window-top-left').click()

      await openRoom({ screen }, otherName)
      await expect(screen.getByTestId('call-window')).toBeVisible()
      await expect(screen.getByTestId('leave-call')).toBeVisible()

      await openRoom({ screen }, callName)
      await expect(screen.getByTestId('call-window')).toBeVisible()
      await expect(screen.getByTestId('composer')).toBeVisible()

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
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const roomId = await createRoom(`Pull window ${stamp}`, 'Hello')
      await signedIn({ app, browser, screen })
      await browser.evaluate(() => {
        localStorage.setItem(
          'twake-chat:call-window',
          JSON.stringify({ x: 200, y: 120, width: 420, height: 340 })
        )
      })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await startCall({ screen })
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

      const corner = { x: box.x + box.width - 3, y: box.y + box.height - 3 }
      await browser.mouse.move(corner.x, corner.y)
      await browser.mouse.down()
      await browser.mouse.move(corner.x + 40, corner.y + 20)
      await browser.mouse.move(corner.x + 80, corner.y + 40)
      await browser.mouse.up()
      const [pulledWidth, pulledHeight] = await sizeOf()
      expect(pulledWidth).toBeGreaterThan(width)
      expect(pulledHeight).toBeGreaterThan(height)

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
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const roomId = await createRoom(`Touch window ${stamp}`, 'Hello')
      await browser.setViewport({ width: 1180, height: 820 })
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
      await signedIn({ app, browser, screen })
      await browser.evaluate(() => {
        sessionStorage.setItem('e2e-coarse-pointer', '1')
        localStorage.setItem(
          'twake-chat:call-window',
          JSON.stringify({ x: 300, y: 200, width: 420, height: 340 })
        )
      })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await startCall({ screen })
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      await screen.getByTestId('call-detach').click()
      await expect(screen.getByTestId('call-window')).toBeVisible()

      const reach = await browser.evaluate(() => {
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
    async ({ app, browser, screen }) => {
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
      await signedIn({ app, browser, screen })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      const hasWindow = await browser.evaluate(
        () => 'documentPictureInPicture' in window
      )
      expect(await isOffered()).toBe(false)
      await startCall({ screen })
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })

      if (!hasWindow) {
        expect(await isOffered()).toBe(false)
        await expect(screen.getByTestId('call-window')).toHaveCount(0)
        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-stage')).toHaveCount(0)
        return
      }

      await expect.poll(isOffered, { timeout: 15_000 }).toBe(true)
      await popOut()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      await expect(screen.getByTestId('call-window')).toHaveCount(0)
      await expect(screen.getByTestId('composer')).toBeVisible()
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
    async ({ app, browser, screen }) => {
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
      await signedIn({ app, browser, screen })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      const hasWindow = await browser.evaluate(
        () => 'documentPictureInPicture' in window
      )
      await startCall({ screen })
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      await screen.getByTestId('call-detach').click()
      await expect(screen.getByTestId('call-window')).toBeVisible()
      await screen.getByTestId('call-window-menu').click()

      if (!hasWindow) {
        await expect(screen.getByTestId('call-window-expand')).toBeVisible()
        await expect(screen.getByTestId('call-window-pop-out')).toHaveCount(0)
        await screen.getByTestId('call-window-expand').click()
        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-stage')).toHaveCount(0)
        return
      }

      await screen.getByTestId('call-window-pop-out').click()
      await expect
        .poll(popped, { timeout: 15_000 })
        .toEqual(['call-stage', 'leave-call'])
      await expect(screen.getByTestId('call-window')).toHaveCount(0)
      await expect(screen.getByTestId('composer')).toBeVisible()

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
    async ({ app, browser, screen }) => {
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
      await signedIn({ app, browser, screen })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      const hasWindow = await browser.evaluate(
        () => 'documentPictureInPicture' in window
      )
      await startCall({ screen })
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 60_000
      })
      await screen.getByTestId('call-detach').click()
      await expect(screen.getByTestId('call-window')).toBeVisible()
      if (!hasWindow) {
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

      await popOutByHand()
      await expect(screen.getByTestId('call-window')).toHaveCount(0)
      await expect(screen.getByTestId('call-popped-out')).toBeVisible()
      await expect(screen.getByTestId('call-bring-back')).toBeVisible()
      await expect(
        screen.getByRole('button', { name: 'Leave the call' })
      ).toBeVisible()

      await screen.getByTestId('call-bring-back').click()
      await expect.poll(popped, { timeout: 15_000 }).toBe(false)
      await expect(screen.getByTestId('call-window')).toBeVisible()
      await expect(screen.getByTestId('call-popped-out')).toHaveCount(0)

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
    async ({ app, browser, screen }) => {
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
      await signedIn({ app, browser, screen })
      const hasWindow = await browser.evaluate(
        () => 'documentPictureInPicture' in window
      )
      if (!hasWindow) {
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

      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await startCall({ screen })
      await screen.getByTestId('join-call').click()
      await expect
        .poll(popped, { timeout: 60_000 })
        .toEqual(['call-stage', 'leave-call'])
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)
      await expect(screen.getByTestId('call-popped-out')).toBeVisible()
      await expect(screen.getByTestId('composer')).toBeVisible()

      await screen.getByTestId('call-bring-back').click()
      await expect.poll(popped, { timeout: 15_000 }).toBeNull()
      await expect(screen.getByTestId('call-stage')).toBeVisible()
      await screen.getByTestId('leave-call').click()
      await expect(screen.getByTestId('call-stage')).toHaveCount(0)

      await setPopOutCalls(false)
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await startCall({ screen })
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
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const firstName = `Fold first ${stamp}`
      const firstId = await createRoom(firstName, 'First call')
      const secondName = `Fold second ${stamp}`
      await createRoom(secondName, 'Second call')
      await signedIn({ app, browser, screen })
      await app.open(`/rooms/${encodeURIComponent(firstId)}`)

      await startCall({ screen })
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

      await startCall({ screen })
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

      await openRoom({ screen }, secondName)
      await startCall({ screen })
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
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const roomId = await createRoom(`Call ${stamp}`, 'Call me when you can')
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        await signedIn({ app, browser, screen })
        await expect(screen.getByTestId('incoming-call')).toBeVisible({
          timeout: 30_000
        })
        await expect(screen.getByTestId('incoming-call')).toContainText(
          `is calling you in Call ${stamp}`
        )
        await expect(screen.getByTestId('incoming-call')).toContainText(/bob/i)
        await expect(screen.getByTestId('answer-call')).toBeVisible()
        await browser.setViewport({ width: 700, height: 720 })
        const invite = await screen
          .getByTestId('incoming-call-card')
          .boundingBox()
        expect(invite?.width).toBeLessThan(500)
        await browser.setViewport({ width: 1280, height: 720 })
        await notesPlayed(browser)
        await screen
          .getByTestId('incoming-call')
          .getByText(`is calling you in Call ${stamp}`)
          .click()
        await expect
          .poll(() => notesPlayed(browser), { timeout: 10_000 })
          .toBeGreaterThan(0)
        await declineRing(screen)
        const rung = await notesPlayed(browser)
        await new Promise(resolve => setTimeout(resolve, 3_000))
        expect(await notesPlayed(browser)).toBe(rung)
        await app.open(`/rooms/${encodeURIComponent(roomId)}`)

        const start = screen.getByTestId('start-call')
        await expect(start).toHaveAttribute(
          'aria-label',
          /Join the call \(1 /,
          { timeout: 30_000 }
        )
        await expect(screen.getByTestId('incoming-call')).toHaveCount(0)
        await expect(screen.getByTestId('ongoing-call')).toContainText(
          'Call in progress, 1 participant'
        )
        await start.click()
        await screen.getByTestId('join-call').click()

        await expect(screen.getByTestId('ongoing-call')).toHaveCount(0)
        await expect(screen.getByTestId('call-tile')).toHaveCount(2, {
          timeout: 30_000
        })
        await expect(screen.getByTestId('incoming-call')).toHaveCount(0)
        await expect
          .poll(() => bobVideoDecodes(browser), { timeout: 30_000 })
          .toBe(true)
        await expect(
          browser.locator('[data-testid="call-tile"]:has-text("bob") video')
        ).toHaveAttribute('data-mirrored', 'false')
        await expect
          .poll(() => soundFlows(browser), { timeout: 30_000 })
          .toBe(true)
        await expect.poll(() => bob.tiles(), { timeout: 30_000 }).toBe(2)

        await expect(screen.getByTestId('room-list')).toBeHidden()
        const widthOf = async (testId: string): Promise<number> =>
          (await screen.getByTestId(testId).boundingBox())?.width ?? 0
        expect(await widthOf('call-stage')).toBeGreaterThan(
          2 * (await widthOf('call-conversation'))
        )
        await expect(screen.getByTestId('composer')).toBeVisible()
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
                measured:
                  !!grid?.firstElementChild &&
                  getComputedStyle(grid.firstElementChild).flexGrow === '0'
              }
            })
          )
          .toEqual({ fits: true, wide: true, measured: true })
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
        await screen.getByTestId('fold-list').click()
        await expect(screen.getByTestId('room-list')).toBeVisible()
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

        const microphone = screen.getByTestId('call-microphone')
        await expect(microphone).toHaveAttribute('aria-pressed', 'true', {
          timeout: 15_000
        })
        await expect(microphone).toHaveAttribute('aria-label', 'Microphone')
        await microphone.click()
        await expect(microphone).toHaveAttribute('aria-pressed', 'false', {
          timeout: 15_000
        })
        await expect(
          screen.getByTestId('call-tile').filter({ hasText: 'You' })
        ).toContainText('Microphone off')
        await microphone.click()
        await expect(microphone).toHaveAttribute('aria-pressed', 'true', {
          timeout: 15_000
        })
        await screen.getByTestId('call-microphone-menu').click()
        const inputs = screen.getByTestId('call-device-audioinput')
        await expect(inputs).toHaveCount(2, { timeout: 15_000 })
        await expect(inputs.first()).toHaveAttribute('aria-checked', 'true')
        await expect(inputs.last()).toHaveAttribute('aria-checked', 'false')
        await expectNoAxeViolations(browser)
        await inputs.last().click()
        await expect(microphone).toHaveAttribute('aria-pressed', 'true')
        await expect(screen.getByTestId('call-error')).toHaveCount(0)
        await browser.evaluate(
          () => new Promise(resolve => setTimeout(resolve, 1_000))
        )
        await screen.getByTestId('call-microphone-menu').click()
        await expect(inputs.last()).toHaveAttribute('aria-checked', 'true', {
          timeout: 15_000
        })
        await browser.keyboard.press('Escape')
        await screen.getByTestId('call-camera').click()
        await expect(screen.getByTestId('call-camera')).toHaveAttribute(
          'aria-pressed',
          'false',
          { timeout: 15_000 }
        )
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
        await expect(screen.getByTestId('room-list')).toBeVisible()
        await expect(screen.getByTestId('ongoing-call')).toBeVisible({
          timeout: 30_000
        })
        await expect(screen.getByTestId('incoming-call')).toHaveCount(0)

        await app.open(`/rooms/${encodeURIComponent(roomId)}`)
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
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const roomId = await createRoom(`Meet ${stamp}`, 'Shall we record?')
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        await aliceJoins({ app, browser, screen }, roomId, 1)
        await expect(screen.getByTestId('call-stage')).toHaveAttribute(
          'data-encrypted',
          'false'
        )

        await screen.getByTestId('call-hand').click()
        await expect(screen.getByTestId('call-hand')).toHaveAttribute(
          'aria-pressed',
          'true',
          { timeout: 30_000 }
        )
        await expect
          .poll(() => bob.hands().some(name => name.includes('alice')), {
            timeout: 30_000
          })
          .toBe(true)
        await screen.getByTestId('call-hand').click()
        await expect.poll(() => bob.hands(), { timeout: 30_000 }).toEqual([])

        await screen.getByTestId('call-subtitles').click()
        await expect(screen.getByTestId('call-subtitles')).toHaveAttribute(
          'aria-pressed',
          'true',
          { timeout: 30_000 }
        )
        await expect(screen.getByTestId('call-error')).toHaveCount(0)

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
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const roomId = await createRoom(`Private ${stamp}`, 'Just us', [], {
        encrypted: true
      })
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        await aliceJoins({ app, browser, screen }, roomId, 1, 2, {
          ring: false
        })
        await expect.poll(() => bob.tiles(), { timeout: 30_000 }).toBe(2)

        await expect
          .poll(() => bobVideoDecodes(browser), { timeout: 30_000 })
          .toBe(true)
        await expect
          .poll(() => soundFlows(browser), { timeout: 30_000 })
          .toBe(true)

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
    async ({ app, browser, screen }) => {
      const roomId = await createRoom(
        `Info video ${String(Date.now())}`,
        'Call from the info',
        []
      )
      await signedIn({ app, browser, screen })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await declineRing(screen, false)
      await screen.getByTestId('pane-title-button').click({ timeout: 30_000 })
      await screen.getByTestId('info-panel').getByTestId('info-video').click()
      await expect(screen.getByTestId('join-call')).toBeVisible({
        timeout: 30_000
      })
      await expect(screen.getByTestId('start-call')).toHaveCount(1)
    }
  )

  test(
    'the camera of the header is the size of the search beside it',
    { timeout: 120_000 },
    async ({ app, browser, screen }) => {
      const roomId = await createRoom(
        `Header icons ${String(Date.now())}`,
        'Camera beside the search',
        []
      )
      await signedIn({ app, browser, screen })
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
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const roomId = await createRoom(`Devices ${stamp}`, 'From two devices')
      const laptop = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      const phone = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        await aliceJoins({ app, browser, screen }, roomId, 1, 3)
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
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const roomId = await createRoom(`Leaver ${stamp}`, 'Stay a while')
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        await aliceJoins({ app, browser, screen }, roomId, 1)
        await screen.getByTestId('leave-call').click()
        await expect(screen.getByTestId('call-stage')).toHaveCount(0)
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
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const roomId = await createRoom(`Standup ${stamp}`, 'Standup at ten')
      await signedIn({ app, browser, screen })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await startCall({ screen })
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-stage')).toBeVisible({
        timeout: 30_000
      })
      const column = screen.getByTestId('call-conversation')
      const toggle = screen.getByTestId('call-thread-toggle')
      await expect(toggle).toHaveText('Show the channel', { timeout: 30_000 })
      await expect(column).toContainText('Meeting thread')
      const said = `Can you hear me ${stamp}`
      const composer = column.getByTestId('composer-input')
      await composer.fill(said)
      await composer.press('Enter')
      await expect(
        column
          .getByRole('log', {
            name: 'Thread replies. Use the arrow keys to move between replies.'
          })
          .getByTestId('message')
          .filter({ hasText: said })
      ).toBeVisible({ timeout: 30_000 })

      await expectNoAxeViolations(browser)

      await toggle.click()
      await expect(toggle).toHaveText('Back to the meeting thread')
      const root = column
        .getByTestId('message')
        .filter({ hasText: 'Meeting started at' })
      await expect(root).toBeVisible({ timeout: 30_000 })
      await expect(root).toContainText(/Meeting started at \d{1,2}:\d{2}/)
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
      await expect(screen.getByTestId('call-thread-toggle')).toHaveCount(0)
    }
  )
  test(
    'a thread opened from the channel beside a call replaces that column, with a Back button (#962)',
    { timeout: 300_000 },
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const roomId = await createRoom(`Lunch ${stamp}`, 'Lunch plans', [
        'Pizza at noon'
      ])
      await signedIn({ app, browser, screen })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      await startCall({ screen })
      await screen.getByTestId('join-call').click()
      const column = screen.getByTestId('call-conversation')
      const toggle = screen.getByTestId('call-thread-toggle')
      await expect(toggle).toHaveText('Show the channel', { timeout: 30_000 })
      await toggle.click()

      await column
        .getByTestId('message')
        .filter({ hasText: 'Lunch plans' })
        .getByTestId('thread-card')
        .click()
      await expect(screen.getByTestId('thread-panel')).toHaveCount(0)
      await expect(
        column
          .getByRole('log', {
            name: 'Thread replies. Use the arrow keys to move between replies.'
          })
          .getByTestId('message')
          .filter({ hasText: 'Pizza at noon' })
      ).toBeVisible({ timeout: 30_000 })
      await expectNoAxeViolations(browser)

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
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const roomId = await createRoomWithOldMessage(
        `Typing ${stamp}`,
        'The oldest message',
        120
      )
      await signedIn({ app, browser, screen })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)
      const channel = screen
        .getByTestId('timeline')
        .first()
        .getByTestId('message')
      await expect(channel.first()).toBeVisible({ timeout: 30_000 })
      await startCall({ screen })
      await screen.getByTestId('join-call').click()
      await expect(screen.getByTestId('call-thread-toggle')).toHaveText(
        'Show the channel',
        { timeout: 30_000 }
      )
      await new Promise(resolve => setTimeout(resolve, 3_000))
      const mounted = await channel.count()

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
    async ({ app, browser, screen }) => {
      const roomId = await bobRoomAliceReadOnly(
        `Read only call ${String(Date.now())}`,
        'Announcements only'
      )
      await signedIn({ app, browser, screen })
      await app.open(`/rooms/${encodeURIComponent(roomId)}`)

      await expect(screen.getByTestId('cannot-post')).toBeVisible({
        timeout: 30_000
      })
      await expect(screen.getByTestId('start-call')).toHaveCount(0)
    }
  )
  test(
    'a 200-character name stays on its call tile, on one line, cut by an ellipsis',
    { timeout: 300_000 },
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const name = `${UNBREAKABLE} ${LONG_NAME}`.slice(0, 200)
      const caller = await registerPerson('longtile', name)
      const roomId = await aliceRoomWith(`Long tile ${stamp}`, [caller])
      const localpart = caller.userId.slice(1, caller.userId.indexOf(':'))
      const other = await bobJoinsTheCall(app.baseUrl ?? '', roomId, localpart)
      try {
        await aliceJoins({ app, browser, screen }, roomId, 1)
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
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const roomId = await createRoom(`Framed call ${stamp}`, 'Call from space')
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
      await signedIn({ app, browser, screen })
      await app.open('/twake-space-e2e/call')
      const frame = browser.locator('iframe[title="Chat"]')
      const chat = browser.frameLocator('iframe[title="Chat"]')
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
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const roomId = await createRoom(`Meeting ${stamp}`, 'Instant meeting')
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
      await signedIn({ app, browser, screen })
      await app.open('/twake-space-e2e/meeting')
      const chat = browser.frameLocator('iframe[title="Chat"]')
      const frameSearch = (): Promise<string> =>
        browser.evaluate(
          () =>
            document.querySelector('iframe')?.contentWindow?.location.search ??
            ''
        )

      await expect(chat.getByTestId('join-call')).toBeVisible({
        timeout: 30_000
      })
      expect(await frameSearch()).toBe('')
      await chat.getByTestId('join-call').click()
      await expect(chat.getByTestId('call-stage')).toBeVisible({
        timeout: 30_000
      })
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

      await browser.evaluate(() => {
        const frame = document.querySelector('iframe')
        if (frame)
          frame.style.cssText =
            'border:0;position:fixed;inset:0;width:100vw;height:100vh'
      })
      await expect(chat.getByTestId('call-conversation')).toBeVisible()

      await chat.getByTestId('leave-call').click()
      await expect(chat.getByTestId('call-stage')).toHaveCount(0)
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
  test(
    'in a call in one tab, the same call is not joined again from another tab',
    { timeout: 300_000 },
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const roomId = await createRoom(`Two tabs ${stamp}`, 'Call me')
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', roomId)
      try {
        await aliceJoins({ app, browser, screen }, roomId, 1)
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
        await expect
          .poll(() => pressed('start-call'), { timeout: 60_000 })
          .toBe(true)
        await expect
          .poll(() => pressed('join-call'), { timeout: 30_000 })
          .toBe(true)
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
  test(
    'inside Twake Space, a call of another room rings, and is answered in place (D110)',
    { timeout: 300_000 },
    async ({ app, browser, screen }) => {
      const stamp = String(Date.now())
      const shownId = await createRoom(`Space room ${stamp}`, 'Shown in Space')
      const callingId = await createRoom(`Other room ${stamp}`, 'Bob calls')
      const callingSpaceId = await putInSpace(`Other space ${stamp}`, callingId)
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
      await signedIn({ app, browser, screen })
      await app.open('/twake-space-e2e/ring')
      const frame = browser.locator('iframe[title="Chat"]')
      const chat = browser.frameLocator('iframe[title="Chat"]')
      const other = browser.frameLocator(
        'iframe[title="Chat of another space"]'
      )
      await expect(chat.getByTestId('timeline')).toBeVisible({
        timeout: 30_000
      })
      await expect(other.getByTestId('timeline')).toBeVisible({
        timeout: 30_000
      })
      await browser.locator('h1').click()
      const bob = await bobJoinsTheCall(app.baseUrl ?? '', callingId)
      try {
        await expect(chat.getByTestId('incoming-call')).toContainText(
          `is calling you in Other room ${stamp}`,
          { timeout: 30_000 }
        )
        await expect(frame).toHaveAttribute('data-fullscreen', 'true')
        await expect(browser.locator('body')).toHaveAttribute(
          'data-notification',
          new RegExp(`^.*bob.* - is calling you in Other room ${stamp}$`, 'i')
        )
        await expect(browser.locator('body')).toHaveAttribute(
          'data-resource',
          callingSpaceId
        )

        await expect(other.getByTestId('incoming-call')).toBeVisible()

        await chat.getByTestId('answer-call').click()
        await expect(other.getByTestId('incoming-call')).toHaveCount(0, {
          timeout: 2_000
        })
        await expect(chat.getByTestId('call-stage')).toBeVisible({
          timeout: 30_000
        })
        await expect(chat.getByTestId('embed-call')).toHaveCount(0)
        await expect(chat.getByTestId('call-conversation')).toContainText(
          'Meeting started at',
          { timeout: 30_000 }
        )
        await expect(chat.getByTestId('pane-header')).toContainText(
          `Other room ${stamp}`
        )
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
        await new Promise(resolve => setTimeout(resolve, 3_000))
        await expect(other.getByTestId('incoming-call')).toHaveCount(0)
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
        await browser.evaluate(() => {
          document
            .querySelector('iframe[title="Chat of another space"]')
            ?.remove()
          return null
        })
        await expect(browser.locator('body')).toHaveAttribute(
          'data-notification',
          ''
        )

        await chat.getByTestId('leave-call').click()
        await expect(chat.getByTestId('call-stage')).toHaveCount(0)
        await expect(frame).toHaveAttribute('data-fullscreen', 'false')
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
