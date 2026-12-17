import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, showRoomInfo, signIn, type Fixtures } from './flows'
import { createRoom } from './rooms'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)'

interface Motion {
  ms: number
  easing: string
}

type Act =
  | { kind: 'click'; selector: string }
  | { kind: 'contextmenu'; selector: string }
  | { kind: 'ctrl+k' }

function fadesAfter(
  { browser }: Pick<Fixtures, 'browser'>,
  act: Act,
  selector: string
): Promise<Motion[]> {
  return browser.evaluate(
    async ([what, css]) => {
      if (what.kind === 'ctrl+k') {
        ;(document.activeElement ?? document.body).dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'k',
            code: 'KeyK',
            ctrlKey: true,
            bubbles: true,
            cancelable: true
          })
        )
      } else if (what.kind === 'click') {
        document.querySelector<HTMLElement>(what.selector)?.click()
      } else {
        document.querySelector(what.selector)?.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: 300,
            clientY: 300
          })
        )
      }
      await new Promise(resolve => requestAnimationFrame(resolve))
      const found: { ms: number; easing: string }[] = []
      for (
        let at: Element | null = document.querySelector(css);
        at;
        at = at.parentElement
      ) {
        const style = getComputedStyle(at)
        const durations = style.transitionDuration.split(',')
        const easings = style.transitionTimingFunction.split(/,(?![^(]*\))/)
        style.transitionProperty.split(',').forEach((property, index) => {
          if (!/opacity|transform|all/.test(property)) return
          found.push({
            ms: parseFloat(durations[index] ?? '0') * 1000,
            easing: (easings[index] ?? '').trim()
          })
        })
      }
      return found
    },
    [act, selector] as const
  )
}

function entrancesOf(
  { browser }: Pick<Fixtures, 'browser'>,
  selector: string
): Promise<string[]> {
  return browser.evaluate(css => {
    const found: string[] = []
    for (
      let at: Element | null = document.querySelector(css);
      at;
      at = at.parentElement
    ) {
      const style = getComputedStyle(at)
      if (
        style.animationName !== 'none' &&
        parseFloat(style.animationDuration) > 0
      ) {
        found.push(`${style.animationName} ${style.animationDuration}`)
      }
    }
    return found
  }, selector)
}

const longest = (motions: Motion[]): number =>
  Math.max(0, ...motions.map(({ ms }) => ms))

async function inRoom(fixtures: Fixtures, prefix: string): Promise<string> {
  const stamp = String(Date.now())
  const text = `${prefix} motion message ${stamp}`
  await createRoom(`${prefix} motion ${stamp}`, text)
  await signIn(fixtures)
  await openRoom(fixtures, `${prefix} motion ${stamp}`)
  return text
}

test('Spotchat shows at once from the keyboard, without a fade', async ({
  app,
  browser,
  screen
}) => {
  await inRoom({ app, browser, screen }, 'Spotchat')

  const opening = await fadesAfter(
    { browser },
    { kind: 'ctrl+k' },
    '[data-testid="switcher-input"]'
  )

  await expect(screen.getByTestId('switcher-input')).toBeVisible()
  expect(longest(opening)).toBe(0)
})

test('the menu of a message: at once at a right click, 150 ms from « … », gone at once', async ({
  app,
  browser,
  screen
}) => {
  const text = await inRoom({ app, browser, screen }, 'Menu')
  const message = screen.getByTestId('message').filter({ hasText: text })
  await message.getByTestId('message-hover').hover()

  const atPointer = await fadesAfter(
    { browser },
    { kind: 'contextmenu', selector: '[data-testid="message-hover"]' },
    '[data-testid="message-menu-items"]'
  )
  await expect(screen.getByTestId('message-menu-items')).toBeVisible()
  expect(longest(atPointer)).toBe(0)

  const leftAfterEscape = await browser.evaluate(async () => {
    ;(document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
    )
    await new Promise(resolve => requestAnimationFrame(resolve))
    await new Promise(resolve => requestAnimationFrame(resolve))
    return document.querySelectorAll('[data-testid="message-menu-items"]')
      .length
  })
  expect(leftAfterEscape).toBe(0)

  await message.getByTestId('message-hover').hover()
  const fromDots = await fadesAfter(
    { browser },
    { kind: 'click', selector: '[data-testid="message-more"]' },
    '[data-testid="message-menu-items"]'
  )
  await expect(screen.getByTestId('message-menu-items')).toBeVisible()
  expect(longest(fromDots)).toBe(150)
  expect(fromDots.map(({ easing }) => easing)).toContain(EASE_OUT)
})

test('the emoji picker of the composer has the keyboard as it opens, in 150 ms', async ({
  app,
  browser,
  screen
}) => {
  await inRoom({ app, browser, screen }, 'Emoji')

  const opening = await fadesAfter(
    { browser },
    { kind: 'click', selector: '[data-testid="composer-emoji"]' },
    '.MuiPopover-paper'
  )
  const isSearchFocused = await browser.evaluate(
    () => document.activeElement?.tagName === 'INPUT'
  )
  expect(longest(opening)).toBe(150)
  expect(opening.map(({ easing }) => easing)).toContain(EASE_OUT)
  expect(isSearchFocused).toBe(true)

  await browser.keyboard.type('smi')
  expect(
    await browser.evaluate(
      () => (document.activeElement as HTMLInputElement | null)?.value
    )
  ).toBe('smi')
})

test('the « Aa » button and the info pane play no entrance of their own', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  await createRoom(`First motion ${stamp}`, 'one')
  await createRoom(`Second motion ${stamp}`, 'two')
  await signIn({ app, browser, screen })
  await openRoom({ screen }, `First motion ${stamp}`)
  await openRoom({ screen }, `Second motion ${stamp}`)

  await expect(screen.getByTestId('composer-formatting-toggle')).toBeVisible()
  expect(
    await entrancesOf({ browser }, '[data-testid="composer-formatting-toggle"]')
  ).toEqual([])

  await showRoomInfo({ screen })
  await expect(screen.getByTestId('info-panel')).toBeVisible()
  expect(
    (await browser.evaluate(
      () =>
        getComputedStyle(
          document.querySelector('[data-testid="info-panel"]') ?? document.body
        ).animationName
    )) ?? ''
  ).toBe('none')
})

test('the menu of Send opens at once at a right click', async ({
  app,
  browser,
  screen
}) => {
  await inRoom({ app, browser, screen }, 'Send menu')
  await screen.getByTestId('composer-input').fill('quiet')

  const opening = await fadesAfter(
    { browser },
    { kind: 'contextmenu', selector: '[data-testid="composer-send"]' },
    '[data-testid="composer-send-silently"]'
  )

  await expect(screen.getByTestId('composer-send-silently')).toBeVisible()
  expect(longest(opening)).toBe(0)
})

test('the copy icon of the share link animates on « copied » only', async ({
  app,
  browser,
  screen
}) => {
  await inRoom({ app, browser, screen }, 'Copy icon')
  await showRoomInfo({ screen })
  await expect(screen.getByTestId('link-copy')).toBeVisible()

  expect(await entrancesOf({ browser }, '[data-testid="link-copy"]')).toEqual(
    []
  )

  await screen.getByTestId('link-copy-button').click()
  await expect(screen.getByTestId('link-copied')).toBeVisible()
  expect(
    (await entrancesOf({ browser }, '[data-testid="link-copied"]')).length
  ).toBeGreaterThan(0)
})
