// Opening a room: from the click on its row to its first message drawn, next
// to the app's own measure `twake-chat:room-open` (src/ui/roomOpenTiming.ts).
import { call, login } from '../matrix.mjs'
import { needRoom, timed } from './02-room-list.mjs'

const MESSAGE = '[data-testid="message"]'
const MEDIA =
  '[data-testid="timeline"] [data-testid="image-preview"] img, [data-testid="timeline"] [data-testid="album-tile"] img'

/** The duration of the last `twake-chat:room-open` measure of the app. */
const appMeasure = page =>
  page.evaluate(
    () =>
      performance.getEntriesByName('twake-chat:room-open').at(-1)?.duration ??
      -1
  )

const otherThan = room =>
  room === 'Channel 150' ? 'Channel 149' : 'Channel 150'

/**
 * One click on a row, timed to `done` (default: a new message drawn). The
 * result also carries the measure of the app, and the first message when
 * `done` is something else.
 */
async function openMeasured(
  ctx,
  room,
  { done = { appear: MESSAGE, first: MESSAGE }, label, timeout = 60_000 } = {}
) {
  const row = await ctx.roomRow(room)
  const out = await timed(ctx, () => row.click(), done, { timeout })
  const also = [
    {
      name: `${label}: measure of the app (twake-chat:room-open)`,
      ms: await appMeasure(ctx.page)
    }
  ]
  if (done.first && done.first !== done.appear)
    also.push({
      name: `${label}: first message drawn`,
      ms: out.firstMs,
      unit: 'ms'
    })
  return { ...out, also }
}

/** A warm switch to `room` (from another room), then back to another one. */
const open = (room, name, options = {}) => ({
  group: 'Open a room',
  name,
  runs: options.runs,
  async prepare(ctx) {
    await needRoom(ctx, room)
    // warm: the chunks of the room, the first sync of its state
    await ctx.openRoom(room)
    await ctx.openRoom(otherThan(room))
  },
  run: ctx => openMeasured(ctx, room, { ...options, label: name }),
  reset: ctx => ctx.openRoom(otherThan(room))
})

/** The first open after a reload of the page: the room list is there, nothing else is warm. */
const firstAfterReload = (room, name) => ({
  group: 'Open a room',
  name,
  runs: 5,
  async prepare(ctx) {
    await needRoom(ctx, room)
  },
  async run(ctx) {
    await ctx.page.goto(`${ctx.app}/`)
    await ctx.page.waitForSelector('[data-testid="room-row"]')
    await ctx.settle(1000)
    return openMeasured(ctx, room, { label: name })
  }
})

/** A public room the account is not in, from another account: its link shows the preview. */
async function unjoinedRoom() {
  const token = await login('load000')
  const alias = 'perf-unjoined'
  try {
    const { room_id: id } = await call(
      'POST',
      '/_matrix/client/v3/createRoom',
      token,
      {
        name: 'Perf unjoined',
        room_alias_name: alias,
        preset: 'public_chat',
        visibility: 'public'
      }
    )
    return id
  } catch {
    return (
      await call(
        'GET',
        `/_matrix/client/v3/directory/room/${encodeURIComponent(`#${alias}:localhost`)}`,
        token
      )
    ).room_id
  }
}

export const scenarios = [
  open('Channel 150', 'Open a small clear channel (Channel 150)'),
  open('Perf 5000', 'Open a 5 000-message room (Perf 5000)'),
  open(
    'Perf 5000 encrypted',
    'Open the encrypted 5 000-message room (until no message is unreadable)',
    {
      done: {
        appear: MESSAGE,
        none: '[data-testid="undecryptable"]',
        first: MESSAGE
      },
      timeout: 120_000
    }
  ),
  open(
    'Perf empty window',
    'Open a room whose sync window holds no message (Perf empty window)'
  ),
  open('Load room 1', 'Open a busy room of 100 members (Load room 1)'),
  {
    group: 'Open a room',
    name: 'Open the media room (Perf media): first image decoded',
    async prepare(ctx) {
      await needRoom(ctx, 'Perf media')
      await ctx.openRoom('Perf media')
      await ctx.openRoom('Channel 150')
    },
    run: ctx =>
      openMeasured(ctx, 'Perf media', {
        done: { image: MEDIA, first: MESSAGE },
        label: 'Open the media room (Perf media)'
      }),
    reset: ctx => ctx.openRoom('Channel 150')
  },
  open('load001', 'Open a direct message (load001)'),
  firstAfterReload(
    'Channel 150',
    'Open a small clear channel: first room opened after a reload'
  ),
  firstAfterReload(
    'Perf 5000',
    'Open the 5 000-message room: first room opened after a reload'
  ),
  {
    group: 'Open a room',
    name: 'Six switches in a row (mean of the six, long tasks per switch)',
    runs: 3,
    async prepare(ctx) {
      for (let i = 0; i < 6; i += 1) await needRoom(ctx, `Channel ${140 + i}`)
      await ctx.openRoom('Channel 140')
    },
    async run(ctx) {
      const times = []
      let longTasksMs = 0
      for (let i = 1; i <= 6; i += 1) {
        // alternate between the two ends so that each switch draws a room again
        const room = `Channel ${140 + (i % 6)}`
        const out = await openMeasured(ctx, room, {
          label: 'Six switches',
          timeout: 30_000
        })
        if (out.timedOut) return out
        times.push(out.ms)
        longTasksMs += out.longTasksMs
        await ctx.settle(300)
      }
      return {
        ms: times.reduce((a, b) => a + b, 0) / times.length,
        longTasksMs: longTasksMs / times.length,
        also: [{ name: 'Six switches: slowest switch', ms: Math.max(...times) }]
      }
    },
    reset: ctx => ctx.openRoom('Channel 150')
  },
  {
    group: 'Open a room',
    name: 'Room link of a room not joined (?via=): preview shown, from the navigation',
    runs: 5,
    async prepare(ctx) {
      ctx.unjoined = await unjoinedRoom()
    },
    async run(ctx) {
      await ctx.page.goto(
        `${ctx.app}/rooms/${encodeURIComponent(ctx.unjoined)}?via=localhost`
      )
      // performance.now() counts from the navigation: no driver delay in it
      const ms = await ctx.page.evaluate(async () => {
        while (performance.now() < 60_000) {
          if (document.querySelector('[data-testid="room-unavailable-join"]'))
            return performance.now()
          await new Promise(resolve => requestAnimationFrame(resolve))
        }
        return -1
      })
      return { ms, timedOut: ms < 0 }
    }
  },
  {
    group: 'Open a room',
    name: 'Join the room of a link (preview, then Join)',
    skip: 'joining writes to the account, and the one public room of the bench is kept unjoined for the preview'
  },
  {
    group: 'Open a room',
    name: 'Open an empty room (empty state)',
    skip: 'the seed has no empty room, and the account may only write in the « Perf write » rooms'
  }
]
