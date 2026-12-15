// Short screen mode, PR 1 (need of 2026-12-02, mockups apres.png / survolA.png,
// « Go A » by Clément): on a wide screen that is not tall, with a mouse
// (min-width 769 px, max-height 700 px, pointer fine: here 1267x627), a
// message takes less height: the time is at the end of a one-line text, the
// thread row is 28 px instead of 41, and
// the seen avatars (« avatars » style) stand beside the bubble, in the slot of
// the toolbar, which replaces them on hover and focus, by opacity only, with
// no shift. At 1440x900 nothing changes.
// What jsdom cannot say: the real heights, the hover rules, the absence of
// shift, the pointer on an album tile.
// Written, not run here: the e2e suite runs at night (D616).
import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { openRoom, signIn, type Fixtures } from './flows'
import { bobReadsUpToLast, createRoom } from './rooms'

const SHORT = { width: 1267, height: 627 }
const NORMAL = { width: 1440, height: 900 }

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

interface Box {
  x: number
  y: number
  width: number
  height: number
}

interface Measure {
  bubble: Box | null
  text: Box | null
  time: Box | null
  seen: Box | null
  toolbar: Box | null
  quote: Box | null
  reactions: Box | null
  seenOpacity: string | null
  toolbarOpacity: string | null
  seenTransition: string | null
  toolbarTransition: string | null
  /** The closest box that holds the avatars and the toolbar, but not the bubble. */
  slot: Box | null
}

/** Where everything of the message that says `text` is, in the page. */
function measure(
  { browser }: Pick<Fixtures, 'browser'>,
  text: string,
  testId = 'message'
): Promise<Measure> {
  return browser.evaluate(
    ([needle, id]) => {
      const rect = (element: Element | Range | null): Box | null => {
        if (!element) return null
        const { x, y, width, height } = element.getBoundingClientRect()
        return { x, y, width, height }
      }
      const message = Array.from(
        document.querySelectorAll(`[data-testid="${id}"]`)
      ).find(item => item.textContent.includes(needle))
      const find = (selector: string): Element | null =>
        message?.querySelector(selector) ?? null
      const range = (match: (value: string) => boolean): Range | null => {
        if (!message) return null
        const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT)
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          if (match(node.textContent)) {
            const found = document.createRange()
            found.selectNodeContents(node)
            return found
          }
        }
        return null
      }
      const bubble = find('[data-testid="message-bubble"]')
      const seen = find('[data-testid="seen-by"]')
      const toolbar = find('[data-testid="message-toolbar"]')
      let slot: Element | null = seen?.parentElement ?? null
      while (slot && toolbar && !slot.contains(toolbar))
        slot = slot.parentElement
      const style = (
        element: Element | null,
        property: string
      ): string | null =>
        element ? getComputedStyle(element).getPropertyValue(property) : null
      // What the eye gets: the code hides a wrapper (`[data-message-seen]`,
      // `[data-message-toolbar]`), so the opacity of the element alone says
      // nothing; it is the product of the ones up to the message.
      const effective = (element: Element | null): string | null => {
        if (!element) return null
        let product = 1
        for (
          let node: Element | null = element;
          node && node !== message?.parentElement;
          node = node.parentElement
        )
          product *= parseFloat(getComputedStyle(node).opacity)
        return String(Math.round(product * 1000) / 1000)
      }
      return {
        bubble: rect(bubble),
        text: rect(range(value => value.includes(needle))),
        time: rect(range(value => /^\s*\d{1,2}:\d{2}/.test(value))),
        seen: rect(seen),
        toolbar: rect(toolbar),
        quote: rect(find('[data-testid="message-quote"]')),
        reactions: rect(find('[data-message-hover-reactions]')),
        seenOpacity: effective(seen),
        toolbarOpacity: effective(toolbar),
        seenTransition: style(seen, 'transition-duration'),
        toolbarTransition: style(toolbar, 'transition-duration'),
        slot: slot && bubble && !slot.contains(bubble) ? rect(slot) : null
      }
    },
    [text, testId] as const
  )
}

/** The avatars shown as « avatars » (Settings › Appearance), then the room again. */
async function showSeenAsAvatars(
  { app, browser }: Pick<Fixtures, 'app' | 'browser'>,
  roomId: string,
  bubbleAlign: 'own-right' | 'left' = 'own-right'
): Promise<void> {
  await browser.evaluate(align => {
    const key = 'twake-chat.display'
    const kept = JSON.parse(localStorage.getItem(key) ?? '{}') as object
    localStorage.setItem(
      key,
      JSON.stringify({ ...kept, seenStyle: 'avatars', bubbleAlign: align })
    )
  }, bubbleAlign)
  await app.open(`/rooms/${encodeURIComponent(roomId)}`)
}

async function alicePost(
  { screen }: Pick<Fixtures, 'screen'>,
  text: string
): Promise<void> {
  await screen.getByTestId('composer-input').fill(text)
  await screen.getByTestId('composer-send').click()
}

const sameBox = (a: Box | null, b: Box | null): void => {
  expect(a).not.toBeNull()
  expect(b).not.toBeNull()
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    expect(Math.abs((a as Box)[key] - (b as Box)[key])).toBeLessThanOrEqual(0.5)
  }
}

test('on a short screen a message takes less height: time at the end of a short text, thin thread row, the same quote as on a normal screen; at 1440x900 nothing changes', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Short messages ${stamp}`
  const root = `Who brings the cake ${stamp}`
  const answer = `Count me in ${stamp}`
  await createRoom(room, root, ['I do'])
  await browser.setViewport(NORMAL)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)

  const rootMessage = screen
    .getByTestId('message')
    .filter({ hasText: root })
    .first()
  await expect(rootMessage).toBeVisible({ timeout: 30_000 })
  await rootMessage.getByTestId('message-hover').hover()
  await rootMessage.getByRole('button', { name: 'Reply' }).click()
  await alicePost({ screen }, answer)
  const reply = screen.getByTestId('message').filter({ hasText: answer })
  await expect(reply.getByTestId('message-quote')).toBeVisible({
    timeout: 30_000
  })

  const measures = async (): Promise<{
    quote: Box
    thread: Box
    answer: Measure
  }> => ({
    quote: (await reply.getByTestId('message-quote').boundingBox()) as Box,
    thread: (await rootMessage.getByTestId('thread-card').boundingBox()) as Box,
    answer: await measure({ browser }, answer)
  })

  // Normal screen: the one-line quote with its author, the thread row of
  // 41 px, the time under the text
  const normal = await measures()
  await expect(reply.getByTestId('message-quote')).toContainText(root)
  expect(Math.round(normal.thread.height)).toBe(41)
  expect(normal.answer.time!.y).toBeGreaterThanOrEqual(
    normal.answer.text!.y + normal.answer.text!.height - 1
  )

  // Short screen
  await browser.setViewport(SHORT)
  await expect(reply).toBeVisible()
  const short = await measures()
  // The quote is the one of every screen (Clément, 2026-12-02): same text, same
  // size, only the place it sits at moves with the layout
  await expect(reply.getByTestId('message-quote')).toContainText(root)
  expect(short.quote.height).toBe(normal.quote.height)
  expect(short.quote.width).toBe(normal.quote.width)
  // The thread row: 28 px
  expect(Math.round(short.thread.height)).toBe(28)
  // The time on the line of a one-line text, the bubble not taller than a line
  expect(short.answer.time!.y).toBeLessThan(
    short.answer.text!.y + short.answer.text!.height
  )
  expect(short.answer.time!.x).toBeGreaterThanOrEqual(
    short.answer.text!.x + short.answer.text!.width - 1
  )
  expect(short.answer.bubble!.height).toBeLessThan(normal.answer.bubble!.height)

  // The quote still goes to the quoted message
  await reply.getByTestId('message-quote').click()
  await expect(rootMessage).toBeVisible()

  // Back to a normal screen: as it was
  await browser.setViewport(NORMAL)
  await expect(reply).toBeVisible()
  const again = await measures()
  sameBox(again.quote, normal.quote)
  expect(Math.round(again.thread.height)).toBe(41)
})

test('on a short screen the seen avatars stand beside the bubble and give way to the toolbar on hover, with no shift', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Short seen ${stamp}`
  const mine = `Seen by Bob ${stamp}`
  const roomId = await createRoom(room, `Hello ${stamp}`)
  await browser.setViewport(SHORT)
  await signIn({ app, browser, screen })
  await showSeenAsAvatars({ app, browser }, roomId)
  await openRoom({ screen }, room)
  await alicePost({ screen }, mine)
  await expect(
    screen.getByTestId('message').filter({ hasText: mine })
  ).toBeVisible({ timeout: 30_000 })
  await bobReadsUpToLast(roomId)
  const message = screen.getByTestId('message').filter({ hasText: mine })
  await expect(message.getByTestId('seen-by')).toBeVisible({ timeout: 30_000 })

  // At rest: the avatars left of the bubble (own message, on the right), at its foot
  await screen.getByTestId('composer-input').hover()
  const rest = await measure({ browser }, mine)
  expect(rest.seen!.x + rest.seen!.width).toBeLessThanOrEqual(
    rest.bubble!.x + 1
  )
  expect(rest.seen!.y + rest.seen!.height).toBeGreaterThan(
    rest.bubble!.y + rest.bubble!.height - 40
  )
  expect(rest.seen!.y).toBeLessThan(rest.bubble!.y + rest.bubble!.height)
  expect(rest.seenOpacity).toBe('1')
  expect(rest.toolbarOpacity).toBe('0')
  // Targets of 24 px at least: the slot
  expect(rest.slot!.height).toBeGreaterThanOrEqual(24)

  // Hover: the toolbar shows, the avatars hide, opacity only, nothing moves
  await message.getByTestId('message-hover').hover()
  await expect(message.getByRole('button', { name: 'Reply' })).toBeVisible()
  const hover = await measure({ browser }, mine)
  expect(hover.toolbarOpacity).toBe('1')
  expect(hover.seenOpacity).toBe('0')
  sameBox(hover.bubble, rest.bubble)
  sameBox(hover.slot, rest.slot)
  sameBox(hover.seen, rest.seen)
  sameBox(hover.toolbar, rest.toolbar)
  // The slot is as wide as the wider of the two
  expect(rest.slot!.width).toBeGreaterThanOrEqual(
    Math.max(rest.seen!.width, rest.toolbar!.width) - 0.5
  )
  // No transition: the swap is at once
  for (const duration of [hover.seenTransition, hover.toolbarTransition]) {
    expect(parseFloat(duration ?? '0')).toBe(0)
  }

  // Away: the avatars come back
  await screen.getByTestId('composer-input').hover()
  await expect(message.getByTestId('seen-by')).toBeVisible()
  expect((await measure({ browser }, mine)).seenOpacity).toBe('1')

  // On a normal screen: under the bubble, as before
  await browser.setViewport(NORMAL)
  await expect(message.getByTestId('seen-by')).toBeVisible()
  const normal = await measure({ browser }, mine)
  expect(normal.seen!.y).toBeGreaterThanOrEqual(
    normal.bubble!.y + normal.bubble!.height - 1
  )
})

test('on a short screen the pointer on a tile of an album hides the toolbar and keeps the avatars', async ({
  app,
  browser,
  screen
}) => {
  const room = `Short album ${String(Date.now())}`
  const roomId = await createRoom(room, 'Two pictures')
  await browser.setViewport(SHORT)
  await signIn({ app, browser, screen })
  await showSeenAsAvatars({ app, browser }, roomId)
  await openRoom({ screen }, room)
  const photo = new URL('../fixtures/photo.png', import.meta.url).pathname
  await screen.getByTestId('composer-file').setInputFiles([photo, photo])
  await screen.getByTestId('composer-send').click()
  const album = screen.getByTestId('image-album')
  await expect(album.getByTestId('album-tile')).toHaveCount(2, {
    timeout: 30_000
  })
  await bobReadsUpToLast(roomId)
  await expect(album.getByTestId('seen-by')).toBeVisible({ timeout: 30_000 })

  const bubble = (await album
    .getByTestId('message-bubble')
    .boundingBox()) as Box
  const seen = (await album.getByTestId('seen-by').boundingBox()) as Box
  // Beside the album, at its foot, on the left (own message)
  expect(seen.x + seen.width).toBeLessThanOrEqual(bubble.x + 1)

  const opacities = (): Promise<string[]> =>
    browser.evaluate(() => {
      const root = document.querySelector('[data-testid="image-album"]')
      return ['seen-by', 'message-toolbar'].map(
        id =>
          getComputedStyle(
            root?.querySelector(`[data-testid="${id}"]`) as Element
          ).opacity
      )
    })

  // The corner of the bubble, off the images: the toolbar of the bubble
  await album.getByTestId('message-bubble').hover({ position: { x: 2, y: 2 } })
  expect(await opacities()).toEqual(['0', '1'])
  // The pointer on an image: that tile has its own menu, the toolbar of the
  // bubble waits, the avatars show
  await album.getByTestId('album-tile').first().hover()
  expect(await opacities()).toEqual(['1', '0'])
})

// The avatars hug the bubble (need 2026-12-02, real app, point a): at most 12 px
// from it, 8 px as the toolbar, on its side of the slot. Two people read the
// room (alice, bob) and the reader of a message is never its author nor the
// user, so « someone else » is the slot on the right of a bubble: an own
// message drawn on the left (all messages on the left), the geometry of
// every message of another person.
for (const [name, align] of [
  ['an own message on the right', 'own-right'],
  ['a message drawn on the left, as one of someone else', 'left']
] as const) {
  test(`on a short screen the seen avatars are at most 12 px from the bubble: ${name}`, async ({
    app,
    browser,
    screen
  }) => {
    const mine = `Close seen ${String(Date.now())}`
    const roomId = await createRoom(`Short close ${mine}`, `Hello ${mine}`)
    await browser.setViewport(SHORT)
    await signIn({ app, browser, screen })
    await showSeenAsAvatars({ app, browser }, roomId, align)
    await openRoom({ screen }, `Short close ${mine}`)
    await alicePost({ screen }, mine)
    const message = screen.getByTestId('message').filter({ hasText: mine })
    await expect(message).toBeVisible({ timeout: 30_000 })
    await bobReadsUpToLast(roomId)
    await expect(message.getByTestId('seen-by')).toBeVisible({
      timeout: 30_000
    })

    await screen.getByTestId('composer-input').hover()
    const { bubble, seen } = await measure({ browser }, mine)
    const gap =
      align === 'left'
        ? seen!.x - (bubble!.x + bubble!.width)
        : bubble!.x - (seen!.x + seen!.width)
    expect(gap).toBeGreaterThanOrEqual(-1)
    expect(gap).toBeLessThanOrEqual(12)
  })
}

test('on a short screen the quick reactions end at the top of the one-line quote, and keyboard focus swaps the toolbar as the hover does, with no box moving', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Short focus ${stamp}`
  const root = `Who brings the cake ${stamp}`
  const answer = `Count me in ${stamp}`
  const roomId = await createRoom(room, root)
  await browser.setViewport(SHORT)
  await signIn({ app, browser, screen })
  await showSeenAsAvatars({ app, browser }, roomId)
  await openRoom({ screen }, room)
  const rootMessage = screen
    .getByTestId('message')
    .filter({ hasText: root })
    .first()
  await expect(rootMessage).toBeVisible({ timeout: 30_000 })
  await rootMessage.getByTestId('message-hover').hover()
  await rootMessage.getByRole('button', { name: 'Reply' }).click()
  await alicePost({ screen }, answer)
  const reply = screen.getByTestId('message').filter({ hasText: answer })
  await expect(reply.getByTestId('message-quote')).toBeVisible({
    timeout: 30_000
  })
  await bobReadsUpToLast(roomId)
  await expect(reply.getByTestId('seen-by')).toBeVisible({ timeout: 30_000 })

  // At rest
  await screen.getByTestId('composer-input').hover()
  const rest = await measure({ browser }, answer)
  expect(rest.seenOpacity).toBe('1')
  expect(rest.toolbarOpacity).toBe('0')

  // Hover: the row of quick reactions ends where the quote starts
  await reply.getByTestId('message-hover').hover()
  await expect(reply.getByRole('button', { name: 'Reply' })).toBeVisible()
  const hover = await measure({ browser }, answer)
  expect(
    Math.abs(hover.reactions!.y + hover.reactions!.height - hover.quote!.y)
  ).toBeLessThanOrEqual(1)

  // Keyboard: from the quote, Tab reaches the toolbar
  await screen.getByTestId('composer-input').hover()
  await reply.getByTestId('message-quote').focus()
  for (let step = 0; step < 8; step++) {
    const inToolbar = await browser.evaluate(
      () =>
        document.activeElement?.closest('[data-testid="message-toolbar"]') !==
        null
    )
    if (inToolbar) break
    await browser.keyboard.press('Tab')
  }
  const focus = await measure({ browser }, answer)
  expect(focus.toolbarOpacity).toBe('1')
  expect(focus.seenOpacity).toBe('0')
  for (const key of [
    'bubble',
    'slot',
    'seen',
    'toolbar',
    'quote',
    'reactions'
  ] as const) {
    sameBox(focus[key], rest[key])
  }
})

test('in the quote of a reply a long quoted text is cut, never the name of its author', async ({
  app,
  browser,
  screen
}) => {
  const stamp = String(Date.now())
  const room = `Long quote ${stamp}`
  const root = `Two more issues on keyboard navigation: on the list screen, press the arrow keys and the focus jumps to the top ${stamp}`
  const answer = `Count me in ${stamp}`
  const shortText = `ok ${stamp}`
  const shortAnswer = `Me too ${stamp}`
  await createRoom(room, root, ['I do', shortText])
  await browser.setViewport(SHORT)
  await signIn({ app, browser, screen })
  await openRoom({ screen }, room)

  const rootMessage = screen
    .getByTestId('message')
    .filter({ hasText: root })
    .first()
  await expect(rootMessage).toBeVisible({ timeout: 30_000 })
  await rootMessage.getByTestId('message-hover').hover()
  await rootMessage.getByRole('button', { name: 'Reply' }).click()
  await alicePost({ screen }, answer)
  const reply = screen.getByTestId('message').filter({ hasText: answer })
  await expect(reply.getByTestId('message-quote')).toBeVisible({
    timeout: 30_000
  })

  // The name is the bold box of the quote that holds the author alone
  const measure = (quoted: string) =>
    browser.evaluate(needle => {
      const quote = [
        ...document.querySelectorAll('[data-testid="message-quote"]')
      ].find(node => node.textContent.includes(needle))
      const boxes = [...(quote?.querySelectorAll<HTMLElement>('*') ?? [])]
      const name = boxes.find(
        node => node.tagName === 'BDI' && node.getAttribute('aria-hidden')
      )
      // The innermost box that holds the text: the one that is cut
      const text = boxes
        .filter(node => node.textContent.includes(needle))
        .at(-1)
      const of = (node?: HTMLElement) => ({
        isCut: node ? node.scrollWidth > node.clientWidth : null,
        width: node?.clientWidth ?? 0
      })
      return { name: of(name), text: of(text) }
    }, quoted)
  const cut = await measure(root.slice(0, 40))
  // The name shows whole, the long text is the one that is cut
  expect(cut.name.width).toBeGreaterThan(0)
  expect(cut.name.isCut).toBe(false)
  expect(cut.text.isCut).toBe(true)

  // A short quoted text leaves the name whole too: its cap is no share of a
  // ghost that fits its content
  const shortMessage = screen
    .getByTestId('message')
    .filter({ hasText: shortText })
    .first()
  await expect(shortMessage).toBeVisible({ timeout: 30_000 })
  await shortMessage.getByTestId('message-hover').hover()
  await shortMessage.getByRole('button', { name: 'Reply' }).click()
  await alicePost({ screen }, shortAnswer)
  const shortReply = screen
    .getByTestId('message')
    .filter({ hasText: shortAnswer })
  await expect(shortReply.getByTestId('message-quote')).toBeVisible({
    timeout: 30_000
  })
  const whole = await measure(shortText)
  expect(whole.name.width).toBeGreaterThan(0)
  expect(whole.name.isCut).toBe(false)
})
