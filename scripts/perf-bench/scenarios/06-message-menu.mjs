// The menu of a message (« … » and right click) and what each item opens.
// Everything written goes to « Perf write B » only; the second person of
// that room is load000, who reads, reacts and writes through the API.
import { call, login, room } from '../matrix.mjs'
import {
  WRITE,
  bubbleOf,
  field,
  hover,
  measureWhen,
  openMenu,
  resetComposer,
  send,
  sendButton,
  stamp
} from './05-composer.mjs'

const GROUP = 'Message menu'
// Where « Forward » sends: the room of the message is not offered, so we own another
const FORWARD = 'Perf forward B'
const MENU = '[data-testid="message-menu-items"]'

const tokens = {}
const tokenOf = async user => (tokens[user] ??= await login(user))
const roomIdOf = page =>
  decodeURIComponent(
    new URL(page.url()).pathname.split('/rooms/')[1].split('/')[0]
  )
/** The id of the event of a bubble (`message-<id>`). */
const eventIdOf = async bubble =>
  (await bubble.getAttribute('id')).replace(/^message-/, '')
let txn = 0

/** `user` (a load account) writes in the room; the bubble once it is on screen. */
async function otherWrites(page, text) {
  const roomId = roomIdOf(page)
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${room(roomId)}/send/m.room.message/bench${Date.now()}x${(txn += 1)}`,
    await tokenOf('load000'),
    { msgtype: 'm.text', body: text }
  )
  const bubble = bubbleOf(page, text)
  await bubble.waitFor({ timeout: 30_000 })
  return bubble
}

/** load000 reads up to the event of `bubble`. */
async function otherReads(page, bubble) {
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${room(roomIdOf(page))}/receipt/m.read/${room(await eventIdOf(bubble))}`,
    await tokenOf('load000'),
    {}
  )
}

const closeMenu = async page => {
  await page.keyboard.press('Escape')
  await page
    .locator(MENU)
    .first()
    .waitFor({ state: 'detached', timeout: 5000 })
    .catch(() => {})
}

/** A scenario of the menu: the room is open, `target(ctx)` makes the bubble to act on. */
const menu = (name, { warm, reset, ...rest }) => ({
  group: GROUP,
  name,
  async prepare(ctx) {
    await ctx.openRoom(WRITE)
    await warm?.(ctx)
  },
  async reset(ctx, i) {
    await reset?.(ctx, i)
    await closeMenu(ctx.page)
    await resetComposer(ctx.page)
  },
  ...rest
})

const own = ctx => send(ctx.page, stamp('Perf menu'))

/** Opens the menu of a fresh own message, then measures the click on `itemId`. */
const item = (name, itemId, done, extra = {}) =>
  menu(name, {
    async run(ctx) {
      const bubble = await (extra.target ?? own)(ctx)
      await extra.before?.(ctx, bubble)
      await openMenu(ctx.page, bubble)
      await extra.afterOpen?.(ctx, bubble)
      return ctx.measure(() => ctx.page.getByTestId(itemId).click(), done)
    },
    reset: extra.reset
  })

const closeThread = async page => {
  const close = page.getByTestId('thread-close').first()
  if (await close.count()) await close.click()
}

export const scenarios = [
  menu('Open the « … » menu (hover, then click)', {
    async run(ctx) {
      const bubble = await own(ctx)
      await hover(ctx.page, bubble)
      return ctx.measure(() => bubble.getByTestId('message-more').click(), {
        appear: MENU
      })
    }
  }),
  menu('Open the menu with a right click', {
    async run(ctx) {
      const bubble = await own(ctx)
      await hover(ctx.page, bubble)
      return ctx.measure(
        () => bubble.getByTestId('message-hover').click({ button: 'right' }),
        { appear: MENU }
      )
    }
  }),
  menu('Menu: « Seen » submenu opened', {
    async run(ctx) {
      const { page } = ctx
      const bubble = await own(ctx)
      await otherReads(page, bubble)
      await openMenu(page, bubble)
      await page.getByTestId('message-seen').waitFor({ timeout: 15_000 })
      return ctx.measure(() => page.getByTestId('message-seen').click(), {
        appear: '[data-testid="message-seen-row"]'
      })
    }
  }),
  menu('Menu: « Reactions » submenu opened', {
    async run(ctx) {
      const { page } = ctx
      const bubble = await own(ctx)
      await call(
        'PUT',
        `/_matrix/client/v3/rooms/${room(roomIdOf(page))}/send/m.reaction/bench${Date.now()}x${(txn += 1)}`,
        await tokenOf('load000'),
        {
          'm.relates_to': {
            rel_type: 'm.annotation',
            event_id: await eventIdOf(bubble),
            key: '👍'
          }
        }
      )
      await bubble.getByTestId('reaction').waitFor({ timeout: 15_000 })
      await openMenu(page, bubble)
      return ctx.measure(() => page.getByTestId('message-reactions').click(), {
        appear: '[data-testid="message-reaction-row"]'
      })
    }
  }),
  {
    group: GROUP,
    name: 'Menu: Translate',
    skip: 'no Scribe on the stack: the item is not offered (D215)'
  },
  menu('Menu: Pin (pin mark and banner shown)', {
    async run(ctx) {
      const { page } = ctx
      const bubble = await own(ctx)
      await openMenu(page, bubble)
      const result = await measureWhen(
        page,
        () => page.getByTestId('message-pin').click(),
        {
          done: `() => !!document.querySelector('[data-testid="message-pin-mark"]')`,
          also: {
            'Menu: Pin, banner of the pinned message shown': `() => !!document.querySelector('[data-testid="pinned-banner"]')`
          }
        }
      )
      // Back to no pin: the next run starts without
      ctx.pinned = bubble
      return result
    },
    async reset(ctx) {
      if (!ctx.pinned) return
      const { page } = ctx
      await closeMenu(page)
      await openMenu(page, ctx.pinned)
      await page.getByTestId('message-pin').click()
      await page
        .locator('[data-testid="message-pin-mark"]')
        .first()
        .waitFor({ state: 'detached', timeout: 15_000 })
      ctx.pinned = null
    }
  }),
  item('Menu: Forward, dialog opened', 'message-forward', {
    appear: '[data-testid="forward-dialog"]'
  }),
  menu('Menu: Forward to a room (dialog closed, message sent)', {
    // The room itself is not offered: a room of ours holds the copies
    async warm(ctx) {
      const { page } = ctx
      const bubble = await own(ctx)
      for (let attempt = 0; attempt < 8; attempt += 1) {
        await openMenu(page, bubble)
        await page.getByTestId('message-forward').click()
        await page.getByTestId('forward-filter').fill(FORWARD)
        await page.waitForTimeout(1500)
        if (
          (await page
            .getByTestId('forward-room')
            .filter({ hasText: FORWARD })
            .count()) > 0
        ) {
          await page.keyboard.press('Escape')
          return
        }
        await page.keyboard.press('Escape')
        if (attempt === 0)
          await call(
            'POST',
            '/_matrix/client/v3/createRoom',
            await tokenOf('perf'),
            {
              name: FORWARD,
              preset: 'private_chat'
            }
          )
        await page.waitForTimeout(3000)
      }
      throw new Error(`${FORWARD} never shows in the forward dialog`)
    },
    async run(ctx) {
      const { page } = ctx
      const bubble = await own(ctx)
      await openMenu(page, bubble)
      await page.getByTestId('message-forward').click()
      await page.getByTestId('forward-dialog').waitFor()
      await page.getByTestId('forward-filter').fill(FORWARD)
      await page
        .getByTestId('forward-room')
        .filter({ hasText: FORWARD })
        .first()
        .click()
      return ctx.measure(() => page.getByTestId('forward-send').click(), {
        gone: '[data-testid="forward-dialog"]'
      })
    }
  }),
  item(
    'Menu: Select (selection bar shown)',
    'message-select',
    { appear: '[data-testid="message-selection-bar"]' },
    {
      async reset(ctx) {
        const cancel = ctx.page.getByTestId('bulk-cancel')
        if (await cancel.count()) await cancel.click()
      }
    }
  ),
  item('Menu: Copy (notice shown)', 'message-copy', {
    appear: '[data-testid="message-notice"]'
  }),
  item('Menu: Copy link (notice shown)', 'message-copy-link', {
    appear: '[data-testid="message-notice"]'
  }),
  item('Menu: Save (notice shown)', 'message-save', {
    appear: '[data-testid="message-notice"]'
  }),
  item(
    'Menu: Start a thread (thread window shown)',
    'message-start-thread',
    { appear: '[data-testid="thread-panel"]' },
    {
      async reset(ctx) {
        await closeThread(ctx.page)
      }
    }
  ),
  menu('Menu: Versions of an edited message (dialog shown)', {
    async run(ctx) {
      const { page } = ctx
      const bubble = await own(ctx)
      // Edited from the API as the same person: the bubble says « (edited) »
      const text = stamp('Perf edited')
      await call(
        'PUT',
        `/_matrix/client/v3/rooms/${room(roomIdOf(page))}/send/m.room.message/bench${Date.now()}x${(txn += 1)}`,
        await tokenOf('perf'),
        {
          msgtype: 'm.text',
          body: `* ${text}`,
          'm.new_content': { msgtype: 'm.text', body: text },
          'm.relates_to': {
            rel_type: 'm.replace',
            event_id: await eventIdOf(bubble)
          }
        }
      )
      await bubbleOf(page, text).waitFor({ timeout: 30_000 })
      await openMenu(page, bubbleOf(page, text))
      return ctx.measure(
        () => page.getByTestId('message-versions-open').click(),
        {
          appear: '[data-testid="message-versions-dialog"]'
        }
      )
    }
  }),
  menu('Menu: Report (dialog shown)', {
    async run(ctx) {
      const { page } = ctx
      const bubble = await otherWrites(page, stamp('Perf from another'))
      await openMenu(page, bubble)
      return ctx.measure(() => page.getByTestId('message-report').click(), {
        appear: '[data-testid="report-message-dialog"]'
      })
    }
  }),
  menu('Menu: Move to thread (thread window shown)', {
    async run(ctx) {
      const { page } = ctx
      const bubble = await otherWrites(page, stamp('Perf question'))
      // A reply that quotes it, then « Move to thread » on that reply
      await hover(page, bubble)
      await bubble.getByTestId('message-reply-quick').click()
      await page.getByTestId('composer-context').waitFor()
      const text = stamp('Perf answer')
      await field(page).fill(text)
      await sendButton(page).click()
      const reply = bubbleOf(page, text)
      await reply
        .getByTestId('message-sending')
        .waitFor({ state: 'detached', timeout: 30_000 })
      await openMenu(page, reply)
      return ctx.measure(
        () => page.getByTestId('message-move-to-thread').click(),
        {
          appear: '[data-testid="thread-panel"]'
        }
      )
    },
    async reset(ctx) {
      await closeThread(ctx.page)
    }
  }),
  {
    group: GROUP,
    name: 'Menu: Ask my assistant',
    skip: 'no assistant (Twake Harness) on the stack: the item is not offered'
  }
]
