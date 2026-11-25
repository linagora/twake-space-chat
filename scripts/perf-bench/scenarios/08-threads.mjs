// Threads: « Perf thread root » of « Perf media » (30 replies, read only) and
// the threads started in « Perf write C », the only room that is written.
import { APP } from '../lib.mjs'
import { call, login, room, roomsByName } from '../matrix.mjs'

const GROUP = 'Threads'
const MEDIA = 'Perf media'
const WRITE = 'Perf write C'

/** The ids of the room and of the root of the thread (read through the API once). */
let ids
async function threadIds() {
  if (ids) return ids
  const token = await login('perf')
  const roomId = (await roomsByName(token)).get(MEDIA)
  const { chunk } = await call(
    'GET',
    `/_matrix/client/v3/rooms/${room(roomId)}/messages?dir=b&limit=100`,
    token
  )
  // The thread is further back than the photos: page until its root
  let events = chunk
  let from
  for (
    let i = 0;
    i < 20 && !events.some(e => e.content?.body === 'Perf thread root');
    i += 1
  ) {
    const page = await call(
      'GET',
      `/_matrix/client/v3/rooms/${room(roomId)}/messages?dir=b&limit=100&from=${encodeURIComponent(from ?? '')}`,
      token
    )
    from = page.end
    events = page.chunk
  }
  const root = events.find(e => e.content?.body === 'Perf thread root')
  ids = { roomId, rootId: root.event_id }
  return ids
}

const panel = ctx => ctx.page.getByTestId('thread-panel')
const windowOf = ctx =>
  ctx.page.locator('[role="dialog"][data-testid="thread-panel"]')

/** The thread window of « Perf media » closed again, its card on screen. */
async function toCard(ctx) {
  const { roomId, rootId } = await threadIds()
  await ctx.page.goto(
    `${APP}/rooms/${encodeURIComponent(roomId)}?event=${encodeURIComponent(rootId)}`
  )
  await ctx.page.getByTestId('thread-card').first().waitFor({ timeout: 30_000 })
  await ctx.settle()
}

async function openFromCard(ctx) {
  await ctx.page.getByTestId('thread-card').first().click()
  await panel(ctx).waitFor()
  await ctx.page.waitForSelector(
    '[data-testid="thread-panel"] [data-testid="message"]'
  )
  await ctx.settle(300)
}

async function closeWindow(ctx) {
  await ctx.page.getByTestId('thread-close').click()
  await ctx.page.waitForSelector('[data-testid="thread-panel"]', {
    state: 'detached'
  })
}

/** Sends `text` in the room composer (unmeasured), waits for the bubble. */
async function say(ctx, text) {
  await ctx.page.getByTestId('composer-input').first().fill(text)
  await ctx.page.getByTestId('composer-send').first().click()
  await ctx.page
    .locator(
      `[data-testid="timeline"] [data-testid="message"]:has-text("${text}")`
    )
    .first()
    .waitFor({ timeout: 30_000 })
  await ctx.page.waitForSelector(
    `[data-testid="message"]:has-text("${text}") [data-testid="message-sending"]`,
    {
      state: 'detached',
      timeout: 30_000
    }
  )
}

/** A thread of « Perf write C » started on a new message, its window open. */
async function ownThread(ctx) {
  const stamp = `Perf thread ${Date.now()}`
  await ctx.openRoom(WRITE)
  await say(ctx, stamp)
  const message = ctx.page
    .locator(`[data-testid="message"]:has-text("${stamp}")`)
    .first()
  await message.getByTestId('message-hover').hover()
  await message.getByTestId('message-start-thread-quick').click()
  await panel(ctx).waitFor()
  await ctx.settle(300)
  return stamp
}

/** A thread window of a thread that has a reply, to fold, expand and close. */
const withOwnThread = scenario => ({
  group: GROUP,
  async prepare(ctx) {
    await ownThread(ctx)
    await panel(ctx).getByTestId('composer-input').fill('first reply')
    await panel(ctx).getByTestId('composer-send').click()
    await ctx.page.waitForSelector(
      '[data-testid="thread-panel"] [data-testid="message-sending"]',
      { state: 'detached', timeout: 30_000 }
    )
    await ctx.settle(300)
  },
  ...scenario
})

export const scenarios = [
  {
    group: GROUP,
    name: 'Open a thread of 30 replies from its card (window shown with its replies)',
    async prepare(ctx) {
      await toCard(ctx)
      await openFromCard(ctx)
      await closeWindow(ctx)
    },
    run: ctx =>
      ctx.measure(() => ctx.page.getByTestId('thread-card').first().click(), {
        text: '[data-testid="thread-panel"]',
        has: 'Thread reply'
      }),
    reset: closeWindow
  },
  {
    group: GROUP,
    name: 'Open a thread by its link (?thread=, in the open room)',
    async prepare(ctx) {
      await toCard(ctx)
    },
    // One evaluate: the clock and the route change are in the page, no round trip
    run: async ctx => {
      const { roomId, rootId } = await threadIds()
      const ms = await ctx.page.evaluate(
        ({ roomId, rootId }) =>
          new Promise(resolve => {
            const startedAt = performance.now()
            history.pushState(
              null,
              '',
              `/rooms/${encodeURIComponent(roomId)}?thread=${encodeURIComponent(rootId)}`
            )
            dispatchEvent(new PopStateEvent('popstate'))
            const tick = () => {
              const open = document.querySelector(
                '[data-testid="thread-panel"]'
              )
              if (open?.textContent.includes('Thread reply'))
                requestAnimationFrame(() =>
                  resolve(performance.now() - startedAt)
                )
              else if (performance.now() - startedAt > 15_000) resolve(-1)
              else requestAnimationFrame(tick)
            }
            tick()
          }),
        { roomId, rootId }
      )
      return { ms, timedOut: ms < 0 }
    },
    reset: closeWindow
  },
  {
    group: GROUP,
    name: 'Reply in a thread: own bubble shown',
    async prepare(ctx) {
      await ownThread(ctx)
    },
    // The thread composer sets no twake-chat:send-* measure (only the room one
    // does): the clock and the bubble are read in the page, from the click
    run: async ctx => {
      const text = `Reply ${Date.now()}`
      await panel(ctx).getByTestId('composer-input').fill(text)
      await ctx.page.evaluate(text => {
        window.__benchReply = new Promise(resolve => {
          const onEvent = event => {
            if (!event.isTrusted) return
            removeEventListener('pointerdown', onEvent, true)
            const startedAt = event.timeStamp
            let shown = -1
            const tick = () => {
              const bubble = [
                ...document.querySelectorAll(
                  '[data-testid="thread-panel"] [data-testid="message"]'
                )
              ].find(el => el.textContent.includes(text))
              if (bubble && shown < 0) shown = performance.now() - startedAt
              if (
                shown >= 0 &&
                !bubble.querySelector('[data-testid="message-sending"]')
              )
                return requestAnimationFrame(() =>
                  resolve({ shown, sent: performance.now() - startedAt })
                )
              if (performance.now() - startedAt > 15_000)
                return resolve({ shown: -1, sent: -1 })
              requestAnimationFrame(tick)
            }
            requestAnimationFrame(tick)
          }
          addEventListener('pointerdown', onEvent, true)
          // No pointerdown (the click went elsewhere): never wait for ever
          setTimeout(() => resolve({ shown: -1, sent: -1 }), 30_000)
        })
      }, text)
      await panel(ctx).getByTestId('composer-send').click()
      const { shown, sent } = await ctx.page.evaluate(() => window.__benchReply)
      return {
        ms: shown,
        timedOut: shown < 0,
        also: [{ name: 'Reply in a thread: confirmed by the server', ms: sent }]
      }
    }
  },
  withOwnThread({
    name: 'Expand the thread to the middle column',
    run: ctx =>
      ctx.measure(
        () =>
          panel(ctx).getByRole('button', { name: 'Expand the thread' }).click(),
        {
          gone: '[role="dialog"][data-testid="thread-panel"]'
        }
      ),
    async reset(ctx) {
      await ctx.page
        .getByRole('main')
        .getByRole('button', { name: 'Shrink the thread' })
        .click()
      await windowOf(ctx).waitFor()
    }
  }),
  withOwnThread({
    name: 'Minimize the thread window',
    run: ctx =>
      ctx.measure(
        () =>
          panel(ctx)
            .getByRole('button', { name: 'Minimize the thread' })
            .click(),
        {
          more: '[data-testid="thread-panel"][data-minimized="true"]'
        }
      ),
    async reset(ctx) {
      await panel(ctx)
        .getByRole('button', { name: 'Restore the thread' })
        .click()
      await ctx.page.waitForSelector(
        '[data-testid="thread-panel"][data-minimized="true"]',
        { state: 'detached' }
      )
    }
  }),
  withOwnThread({
    name: 'Thread menu opens',
    run: ctx =>
      ctx.measure(() => panel(ctx).getByTestId('thread-menu').click(), {
        appear: '[role="menu"]'
      }),
    async reset(ctx) {
      await ctx.page.keyboard.press('Escape')
      await ctx.page.waitForSelector('[role="menu"]', { state: 'detached' })
    }
  }),
  withOwnThread({
    name: 'Close the thread window',
    run: ctx =>
      ctx.measure(() => panel(ctx).getByTestId('thread-close').click(), {
        gone: '[data-testid="thread-panel"]'
      }),
    async reset(ctx) {
      // Its card opens it again
      await ctx.page.getByTestId('thread-card').last().click()
      await panel(ctx).waitFor()
    }
  }),
  {
    group: GROUP,
    name: 'Start a thread from a message (hover button → window)',
    async prepare(ctx) {
      await ctx.openRoom(WRITE)
    },
    run: async ctx => {
      const stamp = `Start ${Date.now()}`
      await say(ctx, stamp)
      const message = ctx.page
        .locator(`[data-testid="message"]:has-text("${stamp}")`)
        .first()
      await message.getByTestId('message-hover').hover()
      const start = message.getByTestId('message-start-thread-quick')
      await start.waitFor()
      return ctx.measure(() => start.click(), {
        appear: '[data-testid="thread-panel"]'
      })
    },
    reset: closeWindow
  },
  {
    group: GROUP,
    name: 'Thread list of the room',
    skip: 'no such view in the app: a thread opens from its card or a link only'
  },
  {
    group: GROUP,
    name: 'Window of a thread with unread replies (folded, with the count)',
    skip: 'needs a second account to reply live in a thread the user takes part in'
  }
]
