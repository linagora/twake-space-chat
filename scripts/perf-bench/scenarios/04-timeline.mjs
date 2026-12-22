import { call, login } from '../matrix.mjs'
import { needRoom, scrollFrames, timed } from './02-room-list.mjs'

const MESSAGE = '[data-testid="message"]'
const BIG = 'Perf 5000'
const OTHER = 'Channel 150'

const olderButton = page =>
  page.getByRole('button', { name: 'Load earlier messages' })

const loadPage = (ctx, done = { more: MESSAGE }) => {
  const button = olderButton(ctx.page)
  return timed(ctx, () => button.click(), done, { timeout: 30_000 })
}

async function reopen(ctx, room) {
  await ctx.openRoom(room === OTHER ? 'Channel 149' : OTHER)
  await ctx.openRoom(room)
}

async function loadPages(ctx, count) {
  for (let i = 0; i < count; i += 1) {
    const before = await ctx.page.locator(MESSAGE).count()
    await olderButton(ctx.page).click()
    await ctx.page.waitForFunction(
      ([css, before]) => document.querySelectorAll(css).length > before,
      [MESSAGE, before],
      { timeout: 30_000 }
    )
    await ctx.settle(300)
  }
}

async function eventBack(roomId, back) {
  const token = await login('perf')
  const { chunk } = await call(
    'GET',
    `/_matrix/client/v3/rooms/${encodeURIComponent(roomId)}/messages?dir=b&limit=${back + 50}&filter=${encodeURIComponent(
      JSON.stringify({ types: ['m.room.message'] })
    )}`,
    token
  )
  return chunk[Math.min(back, chunk.length - 1)].event_id
}

const roomIdOf = page =>
  decodeURIComponent(new URL(page.url()).pathname.split('/')[2])

const inTimeline = id => `[data-testid="timeline"] [id="message-${id}"]`

const followInApp = (page, url) =>
  page.evaluate(url => {
    history.pushState({}, '', url)
    dispatchEvent(new PopStateEvent('popstate'))
  }, url)

export const scenarios = [
  {
    group: 'Message list',
    name: 'Load a page of older history (button, Perf 5000, first page)',
    async prepare(ctx) {
      await needRoom(ctx, BIG)
      await ctx.openRoom(BIG)
    },
    run: ctx => loadPage(ctx),
    reset: ctx => reopen(ctx, BIG)
  },
  {
    group: 'Message list',
    name: 'Load a page of older history (button, Perf 5000, tenth page back)',
    runs: 5,
    async prepare(ctx) {
      await needRoom(ctx, BIG)
      await ctx.openRoom(BIG)
      await loadPages(ctx, 9)
    },
    run: ctx => loadPage(ctx),
    async reset(ctx) {
      await reopen(ctx, BIG)
      await loadPages(ctx, 9)
    }
  },
  {
    group: 'Message list',
    name: 'Load a page of older history (button, encrypted room, first page)',
    async prepare(ctx) {
      await needRoom(ctx, 'Perf 5000 encrypted')
      await ctx.openRoom('Perf 5000 encrypted')
    },
    run: ctx => loadPage(ctx, { more: MESSAGE }),
    reset: ctx => reopen(ctx, 'Perf 5000 encrypted')
  },
  {
    group: 'Message list',
    name: 'Scroll up in a long timeline (3 s of wheel, Perf 5000): slowest frame',
    runs: 5,
    async prepare(ctx) {
      await needRoom(ctx, BIG)
      await ctx.openRoom(BIG)
    },
    run: ctx =>
      scrollFrames(ctx.page, '[data-testid="timeline"]', {
        deltaY: -100,
        label: 'Scroll up in the timeline'
      }),
    reset: ctx => reopen(ctx, BIG)
  },
  {
    group: 'Message list',
    name: 'Scroll up in a room of media (3 s of wheel, Perf media): slowest frame',
    runs: 5,
    async prepare(ctx) {
      await needRoom(ctx, 'Perf media')
      await ctx.openRoom('Perf media')
    },
    run: ctx =>
      scrollFrames(ctx.page, '[data-testid="timeline"]', {
        deltaY: -100,
        label: 'Scroll up in the media room'
      }),
    reset: ctx => reopen(ctx, 'Perf media')
  },
  {
    group: 'Message list',
    name: 'Jump to the pinned message (banner, Perf media)',
    async prepare(ctx) {
      await needRoom(ctx, 'Perf media')
      await ctx.openRoom('Perf media')
      await ctx.page.getByTestId('pinned-banner').waitFor({ timeout: 15_000 })
    },
    async run(ctx) {
      const banner = ctx.page.getByTestId('pinned-banner')
      return ctx.measure(
        () => banner.click(),
        {
          text: `${MESSAGE}[data-highlighted="true"]`,
          has: 'Perf pinned message'
        },
        { timeout: 15_000 }
      )
    },
    async reset(ctx) {
      await reopen(ctx, 'Perf media')
      await ctx.page.getByTestId('pinned-banner').waitFor({ timeout: 15_000 })
    }
  },
  {
    group: 'Message list',
    name: 'Open the list of pinned messages (Perf media)',
    async prepare(ctx) {
      await needRoom(ctx, 'Perf media')
      await ctx.openRoom('Perf media')
      await ctx.page.getByTestId('pinned-list').waitFor({ timeout: 15_000 })
    },
    async run(ctx) {
      const button = ctx.page.getByTestId('pinned-list')
      return ctx.measure(
        () => button.click(),
        {
          appear:
            '[data-testid="pinned-list-item"], [data-testid="pinned-view"]'
        },
        { timeout: 15_000 }
      )
    },
    reset: ctx => ctx.page.keyboard.press('Escape')
  },
  {
    group: 'Message list',
    name: 'Jump to a date (header menu, Perf 5000): message highlighted',
    async prepare(ctx) {
      await needRoom(ctx, BIG)
      await ctx.openRoom(BIG)
    },
    async run(ctx) {
      await ctx.page.getByTestId('header-more').click()
      await ctx.page.getByTestId('menu-jump-to-date').click()
      const go = ctx.page.getByTestId('jump-go')
      await go.waitFor()
      await ctx.settle(300)
      return ctx.measure(
        () => go.click(),
        { appear: `${MESSAGE}[data-highlighted="true"]` },
        { timeout: 30_000 }
      )
    },
    reset: ctx => reopen(ctx, BIG)
  },
  {
    group: 'Message list',
    name: 'Jump to the start of the conversation (header menu, Perf 5000)',
    runs: 5,
    async prepare(ctx) {
      await needRoom(ctx, BIG)
      await ctx.openRoom(BIG)
    },
    async run(ctx) {
      await ctx.page.getByTestId('header-more').click()
      const item = ctx.page.getByTestId('menu-jump-to-start')
      await item.waitFor()
      return ctx.measure(
        () => item.click(),
        { appear: `${MESSAGE}[data-highlighted="true"]` },
        { timeout: 30_000 }
      )
    },
    reset: ctx => ctx.newPageLoad({ room: BIG })
  },
  {
    group: 'Message list',
    name: 'Jump back to the latest message (button, after a jump to the start)',
    runs: 5,
    async prepare(ctx) {
      await needRoom(ctx, BIG)
      await ctx.openRoom(BIG)
    },
    async run(ctx) {
      await ctx.page.getByTestId('header-more').click()
      await ctx.page.getByTestId('menu-jump-to-start').click()
      const button = ctx.page.getByTestId('jump-to-latest')
      await button.waitFor({ timeout: 30_000 })
      await ctx.settle(500)
      return timed(
        ctx,
        () => button.click(),
        { inView: MESSAGE, has: 'Message 5000 of the big room' },
        { timeout: 30_000 }
      )
    },
    reset: ctx => reopen(ctx, BIG)
  },
  {
    group: 'Message list',
    name: 'Follow a link to a message far back (?event=, inside the app, Perf 5000)',
    runs: 5,
    async prepare(ctx) {
      await needRoom(ctx, BIG)
      await ctx.openRoom(BIG)
      ctx.roomPath = new URL(ctx.page.url()).pathname
      ctx.farEvent = await eventBack(roomIdOf(ctx.page), 900)
    },
    run: ctx =>
      timed(
        ctx,
        () =>
          followInApp(
            ctx.page,
            `${ctx.roomPath}?event=${encodeURIComponent(ctx.farEvent)}`
          ),
        { inView: `${inTimeline(ctx.farEvent)}`, has: '' },
        { startNow: true, timeout: 30_000 }
      ),
    reset: ctx => reopen(ctx, BIG)
  },
  {
    group: 'Message list',
    name: 'Open a link to a message far back (?event=, page loaded from the link)',
    runs: 5,
    async prepare(ctx) {
      await needRoom(ctx, BIG)
      await ctx.openRoom(BIG)
      ctx.roomPath = new URL(ctx.page.url()).pathname
      ctx.farEvent = await eventBack(roomIdOf(ctx.page), 900)
    },
    async run(ctx) {
      await ctx.page.goto(
        `${ctx.app}${ctx.roomPath}?event=${encodeURIComponent(ctx.farEvent)}`
      )
      const ms = await ctx.page.evaluate(async selector => {
        while (performance.now() < 60_000) {
          const el = document.querySelector(selector)
          if (
            el &&
            el.getBoundingClientRect().bottom > 0 &&
            el.getBoundingClientRect().top < innerHeight
          )
            return performance.now()
          await new Promise(resolve => requestAnimationFrame(resolve))
        }
        return -1
      }, inTimeline(ctx.farEvent))
      return { ms, timedOut: ms < 0 }
    }
  },
  {
    group: 'Message list',
    name: 'A read receipt of someone else turns the ticks blue (Perf write A)',
    async prepare(ctx) {
      await needRoom(ctx, 'Perf write A')
      await ctx.openRoom('Perf write A')
      ctx.tokens = { perf: await login('perf'), reader: await login('load000') }
      ctx.writeRoom = roomIdOf(ctx.page)
    },
    async run(ctx) {
      const { event_id: eventId } = await call(
        'PUT',
        `/_matrix/client/v3/rooms/${encodeURIComponent(ctx.writeRoom)}/send/m.room.message/receipt${Date.now()}`,
        ctx.tokens.perf,
        { msgtype: 'm.text', body: `Receipt probe ${Date.now()}` }
      )
      await ctx.page.waitForSelector(
        `[id="message-${eventId}"] [data-testid="read-ticks"][data-read="false"]`,
        { timeout: 15_000 }
      )
      await ctx.settle(300)
      return timed(
        ctx,
        () =>
          ctx.page.evaluate(
            ([url, token]) =>
              fetch(url, {
                method: 'POST',
                headers: { authorization: `Bearer ${token}` },
                body: '{}'
              }),
            [
              `http://127.0.0.1:8008/_matrix/client/v3/rooms/${encodeURIComponent(ctx.writeRoom)}/receipt/m.read/${encodeURIComponent(eventId)}`,
              ctx.tokens.reader
            ]
          ),
        {
          appear: `[id="message-${eventId}"] [data-testid="read-ticks"][data-read="true"]`
        },
        { startNow: true, timeout: 20_000 }
      )
    }
  },
  {
    group: 'Message list',
    name: 'Seen by (who read a message)',
    skip: 'one reader only on the stack (load000 in the write rooms): measured with the read ticks above'
  }
]
