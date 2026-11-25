// The composer: typing, sending, replying, editing, deleting, reacting, the
// lists after @ # : /, the pickers, the attachments, the formatting, the
// scheduled messages. Everything written goes to « Perf write B » only.
import { fileURLToPath } from 'node:url'

export const WRITE = 'Perf write B'
const fixture = name =>
  fileURLToPath(new URL(`../../../e2e/fixtures/${name}`, import.meta.url))
const GROUP = 'Composer'

/** In the page: the clock starts at `start` (a trusted click or key by default), `done` is a function. */
function armWhen(opts, before, done, also) {
  const snapshot = before ? before() : undefined
  let longTasksMs = 0
  const observer = new PerformanceObserver(list => {
    for (const entry of list.getEntries()) longTasksMs += entry.duration
  })
  observer.observe({ type: 'longtask' })
  window.__benchWhen = new Promise(resolve => {
    const run = startedAt => {
      const seen = {}
      const tick = () => {
        const elapsed = performance.now() - startedAt
        for (const [name, test] of Object.entries(also))
          if (seen[name] === undefined && test(snapshot))
            seen[name] = performance.now() - startedAt
        if (done(snapshot) || elapsed > opts.timeout) {
          requestAnimationFrame(() => {
            const ms = performance.now() - startedAt
            const rest = () => {
              const waited = performance.now() - startedAt
              for (const [name, test] of Object.entries(also))
                if (seen[name] === undefined && test(snapshot))
                  seen[name] = waited
              if (
                waited < opts.timeout &&
                Object.keys(also).some(name => seen[name] === undefined)
              )
                return requestAnimationFrame(rest)
              setTimeout(() => {
                observer.disconnect()
                resolve({
                  ms,
                  longTasksMs,
                  timedOut: elapsed > opts.timeout,
                  seen: Object.fromEntries(
                    Object.keys(also).map(name => [name, seen[name] ?? -1])
                  )
                })
              }, 300)
            }
            rest()
          })
        } else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }
    if (opts.startNow) return run(performance.now())
    const types = opts.start ?? ['pointerdown', 'keydown']
    const onEvent = event => {
      if (!event.isTrusted && !opts.untrusted) return
      for (const type of types) removeEventListener(type, onEvent, true)
      run(event.timeStamp)
    }
    for (const type of types) addEventListener(type, onEvent, true)
  })
}

/**
 * Like ctx.measure, for a "done" the lib cannot say: `done(snapshot)` and the
 * functions of `also` are written as source strings, run in the page every
 * frame; `before()` takes the snapshot when armed. `also` names more things
 * to time from the same start. Returns { ms, longTasksMs, timedOut, also }.
 */
export async function measureWhen(
  page,
  act,
  { before, done, also = {}, start, untrusted, timeout = 15_000 }
) {
  const alsoSource = `{${Object.entries(also)
    .map(([name, source]) => `${JSON.stringify(name)}: ${source}`)
    .join(',')}}`
  const opts = JSON.stringify({ start, untrusted, timeout })
  await page.evaluate(
    `(${armWhen.toString()})(${opts}, ${before ?? 'undefined'}, ${done}, ${alsoSource})`
  )
  await act()
  const result = await page.evaluate(() => window.__benchWhen)
  return {
    ms: result.ms,
    longTasksMs: result.longTasksMs,
    timedOut: result.timedOut,
    also: Object.entries(result.seen).map(([name, ms]) => ({ name, ms }))
  }
}

let counter = 0
/** A text no other message of the room holds. */
export const stamp = word =>
  `${word} ${Date.now().toString(36)}${(counter += 1)}`

export const bubbleOf = (page, text) =>
  page.getByTestId('message').filter({ hasText: text }).last()
export const field = page => page.getByTestId('composer-input').first()
export const sendButton = page => page.getByTestId('composer-send').first()

/** Types `text` and sends it, unmeasured: the bubble, confirmed by the server. */
export async function send(page, text) {
  await field(page).fill(text)
  await sendButton(page).click()
  const bubble = bubbleOf(page, text)
  await bubble.waitFor({ timeout: 30_000 })
  await bubble
    .getByTestId('message-sending')
    .waitFor({ state: 'detached', timeout: 30_000 })
  return bubble
}

/** Hovers a bubble (unmeasured) so that its buttons show. */
export async function hover(page, bubble) {
  await bubble.scrollIntoViewIfNeeded()
  await bubble.getByTestId('message-hover').hover()
}

/** The menu of a bubble, opened unmeasured. */
export async function openMenu(page, bubble) {
  await hover(page, bubble)
  await bubble.getByTestId('message-more').click()
  await page.getByTestId('message-menu-items').waitFor()
}

/** A moment as a `datetime-local` field takes it, two hours from now. */
export const inTwoHours = () => {
  const date = new Date(Date.now() + 120 * 60_000)
  const two = value => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`
}

export const clearField = async page => {
  await field(page).fill('')
}

/** Back to a quiet composer: no menu, no reply banner, no attachment, no text. */
export async function resetComposer(page) {
  await page.keyboard.press('Escape')
  for (const id of [
    'composer-context-cancel',
    'composer-attachment-remove',
    'composer-code-remove'
  ]) {
    const buttons = page.getByTestId(id)
    while ((await buttons.count()) > 0) await buttons.first().click()
  }
  await clearField(page)
}

/** Waits in the page for the next measure `name` that started after `since`; its duration. */
export const waitMeasure = (page, name, since) =>
  page.evaluate(
    ([name, since]) =>
      new Promise(resolve => {
        const startedAt = performance.now()
        const tick = () => {
          const entry = performance
            .getEntriesByName(name)
            .filter(e => e.startTime >= since)
            .at(-1)
          if (entry) return resolve(entry.duration)
          if (performance.now() - startedAt > 15_000) return resolve(-1)
          setTimeout(tick, 20)
        }
        tick()
      }),
    [name, since]
  )
export const now = page => page.evaluate(() => performance.now())

/** Keystroke to painted frame of each key of `text`: mean, worst, and the long tasks. */
async function typingLatency(page, text) {
  await page.evaluate(() => {
    window.__keys = []
    window.__keyTasks = 0
    window.__keyObserver = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) window.__keyTasks += entry.duration
    })
    window.__keyObserver.observe({ type: 'longtask' })
    window.__onKey = event => {
      if (!event.isTrusted) return
      const at = event.timeStamp
      requestAnimationFrame(() =>
        setTimeout(() => window.__keys.push(performance.now() - at), 0)
      )
    }
    addEventListener('keydown', window.__onKey, true)
  })
  // A key every 25 ms: a frame passes between two, each key is its own
  await page.keyboard.type(text, { delay: 25 })
  await page.waitForTimeout(400)
  return page.evaluate(() => {
    removeEventListener('keydown', window.__onKey, true)
    window.__keyObserver.disconnect()
    const keys = [...window.__keys].sort((a, b) => a - b)
    return {
      mean: keys.reduce((a, b) => a + b, 0) / (keys.length || 1),
      p95: keys[Math.floor(keys.length * 0.95)] ?? -1,
      worst: keys.at(-1) ?? -1,
      count: keys.length,
      tasks: window.__keyTasks
    }
  })
}

const text200 =
  'Typing a long message to see how the composer holds up under a steady stream of keys. '
    .repeat(3)
    .slice(0, 200)

const textOf = `(el => el.value ?? el.textContent)`
const lengthNow = `() => ${textOf}(document.querySelector('[data-testid="composer-input"]')).length`

/** A scenario of the room « Perf write B »; `warm` runs once, `reset` before the composer is cleared. */
const inRoom = (name, { warm, reset, prepare, calm, ...rest }) => ({
  group: GROUP,
  name,
  prepare:
    prepare ??
    (async ctx => {
      await ctx.openRoom(WRITE)
      await warm?.(ctx)
    }),
  async reset(ctx, i) {
    await reset?.(ctx, i)
    // `calm`: no Escape (the lists of the composer are never offered again after one: app bug, tracked apart)
    if (calm) await clearField(ctx.page)
    else await resetComposer(ctx.page)
  },
  ...rest
})

/** A bubble of the room to act on: the last one. */
const lastBubble = page => page.getByTestId('message').last()

/** Menu of the bubble, then an item: the clicks before are unmeasured. */
async function menuItemClick(ctx, bubble, itemId, done, options) {
  await openMenu(ctx.page, bubble)
  return ctx.measure(() => ctx.page.getByTestId(itemId).click(), done, options)
}

// No Escape in warm, reset or prepare: after one the app never offers the list again
const listScenario = (
  name,
  key,
  listId,
  fillText,
  { changes = false } = {}
) => {
  const visible = `[...document.querySelectorAll('[data-testid="${listId}"]')].filter(e => e.getClientRects().length > 0)`
  return inRoom(name, {
    calm: true,
    async warm(ctx) {
      await field(ctx.page).fill(fillText)
      await field(ctx.page).focus()
      await ctx.page.keyboard.press(key)
      await ctx.page.getByTestId(listId).first().waitFor({ timeout: 10_000 })
      await clearField(ctx.page)
    },
    async run(ctx) {
      await field(ctx.page).fill(fillText)
      await field(ctx.page).focus()
      // `changes`: the list may already show for the text before the key; wait for its content to change
      return measureWhen(ctx.page, () => ctx.page.keyboard.press(key), {
        before: changes
          ? `() => ${visible}.map(e => e.innerHTML).join('|')`
          : undefined,
        done: changes
          ? `seen => { const now = ${visible}; return now.length > 0 && now.map(e => e.innerHTML).join('|') !== seen }`
          : `() => ${visible}.length > 0`
      })
    }
  })
}

const attach = (name, files, done, also = {}) =>
  inRoom(name, {
    runs: 6,
    async run(ctx) {
      const { page } = ctx
      return measureWhen(
        page,
        () => page.getByTestId('composer-file').setInputFiles(files),
        {
          start: ['change'],
          untrusted: true,
          done: `() => document.querySelectorAll('[data-testid="composer-attachment"]').length >= ${files.length}`,
          also
        }
      )
    }
  })

/** Chips in the strip, then send: the clock from the click on Send. */
const sendFiles = (name, files, { done, also = {}, runs = 6, before }) =>
  inRoom(name, {
    runs,
    async run(ctx) {
      const { page } = ctx
      await page.getByTestId('composer-file').setInputFiles(files)
      await page
        .getByTestId('composer-attachment')
        .nth(files.length - 1)
        .waitFor()
      // The strip is drawn (a thumbnail) before the click
      await ctx.settle(300)
      const result = await measureWhen(page, () => sendButton(page).click(), {
        before: before ?? `() => ${messages}.length`,
        done,
        also
      })
      await page
        .getByTestId('message-sending')
        .first()
        .waitFor({ state: 'detached', timeout: 60_000 })
        .catch(() => {})
      return result
    }
  })

const inTimeline = css => `[data-testid="timeline"] ${css}`
const messages = `[...document.querySelectorAll('[data-testid="timeline"] [data-testid="message"]')]`
/** A new bubble whose last message holds `css`; the snapshot is the count of bubbles. */
const newBubbleWith = css =>
  `n => ${messages}.length > n && !!${messages}.at(-1)?.querySelector('${css}')`

export const scenarios = [
  // Typing ---------------------------------------------------------------
  inRoom('Type one character (key pressed to character drawn)', {
    async warm(ctx) {
      await field(ctx.page).click()
      await ctx.page.keyboard.press('a')
      await clearField(ctx.page)
    },
    async run(ctx) {
      const { page } = ctx
      await field(page).fill('')
      await field(page).focus()
      const result = await measureWhen(page, () => page.keyboard.press('a'), {
        before: lengthNow,
        done: `n => (${lengthNow})() > n`
      })
      return result
    }
  }),
  inRoom('Type a 200-character message (mean keystroke to frame)', {
    runs: 5,
    async run(ctx) {
      const { page } = ctx
      await field(page).fill('')
      await field(page).focus()
      const keys = await typingLatency(page, text200)
      return {
        ms: keys.mean,
        longTasksMs: keys.tasks,
        timedOut: keys.count < 150,
        also: [
          {
            name: 'Type a 200-character message: slowest keystroke',
            ms: keys.worst
          },
          {
            name: 'Type a 200-character message: 95th percentile keystroke',
            ms: keys.p95
          }
        ]
      }
    }
  }),
  // Sending, replying, editing, deleting --------------------------------------
  inRoom('Send a message (own bubble shown)', {
    async warm(ctx) {
      await send(ctx.page, stamp('warm'))
    },
    async run(ctx) {
      const { page } = ctx
      const text = stamp('Perf send')
      await field(page).fill(text)
      const since = await now(page)
      const result = await ctx.measure(() => sendButton(page).click(), {
        measure: 'twake-chat:send-shown'
      })
      const sent = await waitMeasure(page, 'twake-chat:send-sent', since)
      await bubbleOf(page, text)
        .getByTestId('message-sending')
        .waitFor({ state: 'detached', timeout: 30_000 })
      return {
        ...result,
        also: [{ name: 'Send a message: confirmed by the server', ms: sent }]
      }
    }
  }),
  inRoom('Reply: banner of the reply shown (hover, then the arrow)', {
    async run(ctx) {
      const { page } = ctx
      const bubble = lastBubble(page)
      await hover(page, bubble)
      return ctx.measure(
        () => bubble.getByTestId('message-reply-quick').click(),
        {
          appear: '[data-testid="composer-context"]'
        }
      )
    }
  }),
  inRoom('Reply: send it (bubble with its quote shown)', {
    async run(ctx) {
      const { page } = ctx
      const bubble = lastBubble(page)
      await hover(page, bubble)
      await bubble.getByTestId('message-reply-quick').click()
      await page.getByTestId('composer-context').waitFor()
      await field(page).fill(stamp('Perf reply'))
      return ctx.measure(() => sendButton(page).click(), {
        more: inTimeline('[data-testid="message-quote"]')
      })
    },
    // The next run quotes the last bubble: it must be the confirmed one
    async reset(ctx) {
      await ctx.page
        .getByTestId('message-sending')
        .first()
        .waitFor({ state: 'detached', timeout: 30_000 })
    }
  }),
  inRoom('Edit: banner of the edit shown', {
    async run(ctx) {
      const { page } = ctx
      const bubble = await send(page, stamp('Perf to edit'))
      return menuItemClick(ctx, bubble, 'message-edit', {
        appear: '[data-testid="composer-context"]'
      })
    }
  }),
  inRoom('Edit: send the new text (edited bubble shown)', {
    async run(ctx) {
      const { page } = ctx
      const bubble = await send(page, stamp('Perf to edit'))
      await openMenu(page, bubble)
      await page.getByTestId('message-edit').click()
      await page.getByTestId('composer-context').waitFor()
      const text = stamp('Perf edited')
      await field(page).fill(text)
      return measureWhen(page, () => sendButton(page).click(), {
        done: `() => [...document.querySelectorAll('[data-testid="message"]')].some(m => m.textContent.includes(${JSON.stringify(text)}) && m.textContent.includes('(edited)'))`
      })
    }
  }),
  inRoom('Delete: confirmation dialog shown', {
    async run(ctx) {
      const { page } = ctx
      const bubble = await send(page, stamp('Perf to delete'))
      return menuItemClick(ctx, bubble, 'message-delete', {
        appear: '[data-testid="confirm-delete"]'
      })
    },
    async reset(ctx) {
      await ctx.page.keyboard.press('Escape')
    }
  }),
  inRoom('Delete: confirm (message replaced by its notice)', {
    async run(ctx) {
      const { page } = ctx
      const bubble = await send(page, stamp('Perf to delete'))
      await openMenu(page, bubble)
      await page.getByTestId('message-delete').click()
      await page.getByTestId('confirm-delete').waitFor()
      return ctx.measure(() => page.getByTestId('confirm-delete').click(), {
        more: '[data-testid="notice-deleted"]'
      })
    }
  }),
  // Reactions ------------------------------------------------------------
  inRoom('React: quick reaction of the hover row', {
    async run(ctx) {
      const { page } = ctx
      const bubble = await send(page, stamp('Perf to react'))
      await hover(page, bubble)
      const quick = bubble
        .getByTestId('message-hover-reactions')
        .getByTestId('quick-reaction')
        .first()
      return ctx.measure(() => quick.click(), {
        more: '[data-testid="reaction"]'
      })
    }
  }),
  inRoom('React: full picker opened (chevron of the hover row)', {
    async run(ctx) {
      const { page } = ctx
      const bubble = await send(page, stamp('Perf to react'))
      await hover(page, bubble)
      return ctx.measure(
        () => bubble.getByTestId('hover-more-reactions').click(),
        {
          appear: 'button[aria-label="React with 🎉"]'
        }
      )
    }
  }),
  inRoom('React: pick an emoji in the full picker', {
    async run(ctx) {
      const { page } = ctx
      const bubble = await send(page, stamp('Perf to react'))
      await hover(page, bubble)
      await bubble.getByTestId('hover-more-reactions').click()
      const pick = page.getByRole('button', { name: 'React with 🎉' }).last()
      await pick.waitFor()
      return ctx.measure(() => pick.click(), {
        more: '[data-testid="reaction"]'
      })
    }
  }),
  // The lists of the composer -----------------------------------------------
  listScenario(
    'Mentions: list after « @ » (room of 2 people)',
    '@',
    'mention-suggestions',
    ''
  ),
  {
    ...listScenario(
      'Mentions: list after « @ » (room of 100 people)',
      '@',
      'mention-suggestions',
      ''
    ),
    async prepare(ctx) {
      await ctx.openRoom('Load room 1')
      await field(ctx.page).click()
      await ctx.page.keyboard.press('@')
      await ctx.page
        .getByTestId('mention-suggestions')
        .first()
        .waitFor({ timeout: 10_000 })
      await clearField(ctx.page)
    }
  },
  // On purpose: the app bug after Escape (fixed in PR #1407); expected to fail until then
  inRoom('Mention list again after Escape', {
    calm: true,
    runs: 3,
    async run(ctx) {
      const { page } = ctx
      const list = page.getByTestId('mention-suggestions').first()
      await field(page).fill('')
      await field(page).focus()
      await page.keyboard.press('@')
      // No list shown then closed by Escape, no proof: the run fails
      await list.waitFor({ timeout: 10_000 })
      await page.keyboard.press('Escape')
      await list.waitFor({ state: 'hidden', timeout: 3_000 })
      await clearField(page)
      await field(page).focus()
      return measureWhen(page, () => page.keyboard.press('@'), {
        timeout: 3_000,
        done: `() => [...document.querySelectorAll('[data-testid="mention-suggestions"]')].some(e => e.getClientRects().length > 0)`
      })
    }
  }),
  listScenario('Rooms: list after « # »', '#', 'room-suggestions', ''),
  {
    group: GROUP,
    name: 'Commands: list after « / »',
    skip: 'no command to offer: they come from the assistant of the user or the creator of the platform (no harness here)'
  },
  listScenario(
    'Emoji: suggestions after « : » and three letters',
    'i',
    'emoji-suggestions',
    ':sm',
    { changes: true }
  ),
  // The picker -----------------------------------------------------------
  {
    group: GROUP,
    name: 'Emoji picker: first opening in the page (emoji data loads)',
    runs: 5,
    prepare: ctx => ctx.newPageLoad({ room: WRITE }),
    run: ctx =>
      ctx.measure(() => ctx.page.getByTestId('composer-emoji').click(), {
        appear: '[data-testid="emoji-picker"]'
      }),
    reset: ctx => ctx.newPageLoad({ room: WRITE })
  },
  {
    group: GROUP,
    name: 'Emoji picker: first opening (its chunk loads)',
    runs: 1,
    async prepare(ctx) {
      await ctx.openRoom(WRITE)
    },
    async run(ctx) {
      return ctx.measure(() => ctx.page.getByTestId('composer-emoji').click(), {
        appear: '[data-testid="emoji-picker"]'
      })
    },
    async reset(ctx) {
      await ctx.page.keyboard.press('Escape')
    }
  },
  inRoom('Emoji picker: opening (warm)', {
    async warm(ctx) {
      await ctx.page.getByTestId('composer-emoji').click()
      await ctx.page.getByTestId('emoji-picker').waitFor()
      await ctx.page.keyboard.press('Escape')
      await ctx.page
        .getByTestId('emoji-picker')
        .waitFor({ state: 'detached' })
        .catch(() => {})
    },
    async run(ctx) {
      return ctx.measure(() => ctx.page.getByTestId('composer-emoji').click(), {
        appear: '[data-testid="emoji-picker"]'
      })
    }
  }),
  inRoom('Emoji picker: type a name in its search', {
    async warm(ctx) {
      await ctx.page.getByTestId('composer-emoji').click()
      await ctx.page.getByTestId('emoji-picker').waitFor()
      await ctx.page.getByTestId('emoji-search').locator('input').fill('')
      await ctx.page.getByTestId('emoji-search').locator('input').press('s')
      await ctx.page.keyboard.press('Escape')
    },
    async run(ctx) {
      const { page } = ctx
      await page.getByTestId('composer-emoji').click()
      await page.getByTestId('emoji-picker').waitFor()
      await ctx.settle(300)
      const search = page.getByTestId('emoji-search').locator('input')
      await search.fill('par')
      await search.focus()
      // « par » then « t »: the grid narrows to the party emojis
      return measureWhen(page, () => search.press('t'), {
        before: `() => document.querySelectorAll('[data-testid="emoji-picker"] button').length`,
        done: `n => document.querySelectorAll('[data-testid="emoji-picker"] button').length !== n`
      })
    }
  }),
  {
    group: GROUP,
    name: 'GIF tab of the picker',
    skip: 'no GIF proxy (TWAKE_PROXY_URL) on the e2e stack: the tab is not offered'
  },
  // Attachments ---------------------------------------------------------
  attach('Attach an image (chip shown)', [fixture('photo.png')], {
    'Attach an image: thumbnail decoded': `() => [...document.querySelectorAll('[data-testid="composer-attachment"] img')].some(i => i.complete && i.naturalWidth > 0)`
  }),
  attach('Attach a large image (chip shown)', [fixture('large-photo.png')], {
    'Attach a large image: thumbnail decoded': `() => [...document.querySelectorAll('[data-testid="composer-attachment"] img')].some(i => i.complete && i.naturalWidth > 0)`
  }),
  attach(
    'Attach 4 images (chips shown)',
    Array(4).fill(fixture('photo.png')),
    {}
  ),
  attach('Attach a video (chip shown)', [fixture('clip.mp4')], {}),
  attach('Attach a PDF file (chip shown)', [fixture('report.pdf')], {}),
  sendFiles('Send an image (bubble shown)', [fixture('photo.png')], {
    done: newBubbleWith('[data-testid="image-preview"]'),
    also: {
      'Send an image: image decoded in the timeline': `n => ${messages}.length > n && ${messages}.at(-1)?.querySelector('[data-testid="image-preview"] img')?.complete === true`
    }
  }),
  sendFiles(
    'Send an album of 4 images (album shown)',
    Array(4).fill(fixture('photo.png')),
    {
      runs: 4,
      before: `() => document.querySelectorAll('[data-testid="timeline"] [data-testid="album-tile"]').length`,
      done: `n => document.querySelectorAll('[data-testid="timeline"] [data-testid="album-tile"]').length >= n + 4`,
      also: {
        'Send an album of 4 images: 4 tiles decoded': `n => { const tiles = [...document.querySelectorAll('[data-testid="timeline"] [data-testid="album-tile"]')]; return tiles.length >= n + 4 && tiles.slice(-4).every(t => { const i = t.querySelector('img'); return i && i.complete && i.naturalWidth > 0 }) }`
      }
    }
  ),
  sendFiles('Send a video (preview shown)', [fixture('clip.mp4')], {
    done: newBubbleWith('[data-testid="video-preview"]')
  }),
  sendFiles('Send a PDF file (file chip shown)', [fixture('report.pdf')], {
    done: newBubbleWith('[data-testid="file-chip"]')
  }),
  // Voice, poll ------------------------------------------------------------
  inRoom('Voice message: recorder shown', {
    async run(ctx) {
      return ctx.measure(() => ctx.page.getByTestId('composer-voice').click(), {
        appear: '[data-testid="voice-recorder"]'
      })
    },
    async reset(ctx) {
      await ctx.page.getByTestId('voice-cancel').click()
      await ctx.page
        .getByTestId('voice-recorder')
        .waitFor({ state: 'detached' })
    }
  }),
  inRoom('Voice message: send it (voice bubble shown)', {
    runs: 5,
    async run(ctx) {
      const { page } = ctx
      await page.getByTestId('composer-voice').click()
      await page.getByTestId('voice-recorder').waitFor()
      await page.waitForTimeout(1500)
      const result = await ctx.measure(
        () => page.getByTestId('voice-send').click(),
        {
          more: inTimeline('[data-testid="voice-message"]')
        }
      )
      await page
        .getByTestId('message-sending')
        .first()
        .waitFor({ state: 'detached', timeout: 60_000 })
        .catch(() => {})
      return result
    }
  }),
  {
    ...inRoom('Poll: dialog opened (first opening, its chunk loads)', {
      async run(ctx) {
        const { page } = ctx
        await page.getByTestId('composer-attach').click()
        return ctx.measure(() => page.getByTestId('composer-poll').click(), {
          appear: '[data-testid="poll-dialog"]'
        })
      }
    }),
    runs: 1
  },
  {
    group: GROUP,
    name: 'Poll: dialog opened (first opening in the page)',
    runs: 5,
    prepare: ctx => ctx.newPageLoad({ room: WRITE }),
    async run(ctx) {
      await ctx.page.getByTestId('composer-attach').click()
      return ctx.measure(() => ctx.page.getByTestId('composer-poll').click(), {
        appear: '[data-testid="poll-dialog"]'
      })
    },
    reset: ctx => ctx.newPageLoad({ room: WRITE })
  },
  inRoom('Poll: dialog opened (warm)', {
    async warm(ctx) {
      await ctx.page.getByTestId('composer-attach').click()
      await ctx.page.getByTestId('composer-poll').click()
      await ctx.page.getByTestId('poll-dialog').waitFor()
      await ctx.page.keyboard.press('Escape')
      await ctx.page.getByTestId('poll-dialog').waitFor({ state: 'detached' })
    },
    async run(ctx) {
      const { page } = ctx
      await page.getByTestId('composer-attach').click()
      return ctx.measure(() => page.getByTestId('composer-poll').click(), {
        appear: '[data-testid="poll-dialog"]'
      })
    },
    async reset(ctx) {
      await ctx.page.keyboard.press('Escape')
      await ctx.page.getByTestId('poll-dialog').waitFor({ state: 'detached' })
    }
  }),
  inRoom('Poll: create it (poll card shown)', {
    runs: 5,
    async run(ctx) {
      const { page } = ctx
      await page.getByTestId('composer-attach').click()
      await page.getByTestId('composer-poll').click()
      await page.getByTestId('poll-dialog').waitFor()
      await page.getByTestId('poll-question').fill(stamp('Perf poll'))
      await page.getByTestId('poll-answer-field').nth(0).fill('Yes')
      await page.getByTestId('poll-answer-field').nth(1).fill('No')
      return ctx.measure(() => page.getByTestId('poll-submit').click(), {
        more: inTimeline('[data-testid="poll"]')
      })
    }
  }),
  {
    group: GROUP,
    name: 'Attach from Drive',
    skip: 'no Twake workplace (TWAKE_DRIVE_URL): the Drive entry of the « + » menu is not offered'
  },
  {
    group: GROUP,
    name: 'Schedule a meeting',
    skip: 'no Twake workplace nor Calendar intent on the e2e stack: the entry is not offered'
  },
  // Formatting ---------------------------------------------------------------
  inRoom('Formatting: toolbar shown (toggle)', {
    async warm(ctx) {
      await ctx.page.getByTestId('composer-formatting-toggle').click()
      await ctx.page.getByTestId('composer-formatting').waitFor()
      await ctx.page.getByTestId('composer-formatting-toggle').click()
      await ctx.page
        .getByTestId('composer-formatting')
        .waitFor({ state: 'hidden' })
    },
    async run(ctx) {
      return ctx.measure(
        () => ctx.page.getByTestId('composer-formatting-toggle').click(),
        {
          appear: '[data-testid="composer-formatting"]'
        }
      )
    },
    async reset(ctx) {
      await ctx.page.getByTestId('composer-formatting-toggle').click()
      await ctx.page
        .getByTestId('composer-formatting')
        .waitFor({ state: 'hidden' })
    }
  }),
  ...['bold', 'italic', 'underline', 'strike', 'quote', 'code'].map(format =>
    inRoom(`Formatting: ${format.replace('_', ' ')} button (text changed)`, {
      async warm(ctx) {
        await ctx.page.getByTestId('composer-formatting-toggle').click()
        await ctx.page.getByTestId('composer-formatting').waitFor()
      },
      async run(ctx) {
        const { page } = ctx
        await field(page).fill('Some words to format')
        await field(page).focus()
        await page.keyboard.press('ControlOrMeta+a')
        return measureWhen(
          page,
          () => page.getByTestId(`format-${format}`).click(),
          {
            before: `() => ${textOf}(document.querySelector('[data-testid="composer-input"]'))`,
            done: `text => ${textOf}(document.querySelector('[data-testid="composer-input"]')) !== text`
          }
        )
      }
    })
  ),
  {
    group: GROUP,
    name: 'Formatting: ordered and bullet list buttons',
    skip: 'the lists are not in the toolbar of this layout (only bold, italic, underline, strike, link, quote, code, code block)'
  },
  inRoom('Formatting: code block button (card shown)', {
    async warm(ctx) {
      await ctx.page.getByTestId('composer-formatting-toggle').click()
      await ctx.page.getByTestId('composer-formatting').waitFor()
    },
    async run(ctx) {
      const { page } = ctx
      await field(page).fill('')
      await field(page).focus()
      return ctx.measure(() => page.getByTestId('format-code_block').click(), {
        appear: '[data-testid="composer-code-card"]'
      })
    }
  }),
  inRoom('Formatting: link button (link dialog shown)', {
    async warm(ctx) {
      await ctx.page.getByTestId('composer-formatting-toggle').click()
      await ctx.page.getByTestId('composer-formatting').waitFor()
    },
    async run(ctx) {
      const { page } = ctx
      await field(page).fill('A link')
      await field(page).focus()
      await page.keyboard.press('ControlOrMeta+a')
      return ctx.measure(() => page.getByTestId('format-link').click(), {
        appear: '[data-testid="link-dialog"]'
      })
    },
    async reset(ctx) {
      await ctx.page.getByTestId('link-dialog-close').click()
      await resetComposer(ctx.page)
    }
  }),
  // Schedule, send without sound -----------------------------------------------
  inRoom('Send menu: right click on Send (menu shown)', {
    async run(ctx) {
      const { page } = ctx
      await field(page).fill(stamp('Perf menu'))
      return ctx.measure(() => sendButton(page).click({ button: 'right' }), {
        appear: '[data-testid="composer-send-silently"]'
      })
    }
  }),
  inRoom('Send without sound (bubble shown)', {
    async run(ctx) {
      const { page } = ctx
      const text = stamp('Perf silent')
      await field(page).fill(text)
      await sendButton(page).click({ button: 'right' })
      await page.getByTestId('composer-send-silently').waitFor()
      return measureWhen(
        page,
        () => page.getByTestId('composer-send-silently').click(),
        {
          done: `() => [...document.querySelectorAll('[data-testid="timeline"] [data-testid="message"]')].some(m => m.textContent.includes(${JSON.stringify(text)}))`
        }
      )
    }
  }),
  inRoom('Schedule: dialog shown', {
    async run(ctx) {
      const { page } = ctx
      await field(page).fill(stamp('Perf scheduled'))
      await sendButton(page).click({ button: 'right' })
      await page.getByTestId('composer-schedule').waitFor()
      return ctx.measure(() => page.getByTestId('composer-schedule').click(), {
        appear: '[data-testid="schedule-dialog"]'
      })
    },
    async reset(ctx) {
      await ctx.page.getByTestId('schedule-cancel').click()
      await resetComposer(ctx.page)
    }
  }),
  inRoom('Schedule: confirm (toast shown)', {
    runs: 5,
    async run(ctx) {
      const { page } = ctx
      await field(page).fill(stamp('Perf scheduled'))
      await sendButton(page).click({ button: 'right' })
      await page.getByTestId('composer-schedule').click()
      await page.getByTestId('schedule-dialog').waitFor()
      await page.getByTestId('schedule-when').fill(inTwoHours())
      return ctx.measure(() => page.getByTestId('schedule-confirm').click(), {
        appear: '[data-testid="schedule-done-toast"]'
      })
    }
  }),
  inRoom('Scheduled messages: view opened', {
    async prepare(ctx) {
      await ctx.openRoom(WRITE)
      // One scheduled message to list, so that the button is there
      const { page } = ctx
      if ((await page.getByTestId('composer-scheduled').count()) === 0) {
        await field(page).fill(stamp('Perf scheduled'))
        await sendButton(page).click({ button: 'right' })
        await page.getByTestId('composer-schedule').click()
        await page.getByTestId('schedule-when').fill(inTwoHours())
        await page.getByTestId('schedule-confirm').click()
        await page.getByTestId('schedule-done-toast').waitFor()
        await page.getByTestId('composer-scheduled').waitFor()
      }
    },
    async run(ctx) {
      return ctx.measure(
        () => ctx.page.getByTestId('composer-scheduled').click(),
        {
          appear: '[data-testid="scheduled-view"]'
        }
      )
    },
    async reset(ctx) {
      await ctx.page.getByTestId('scheduled-back').click()
      await ctx.page.getByTestId('composer-input').first().waitFor()
    }
  }),
  {
    group: GROUP,
    name: 'Scribe (rewrite, translate)',
    skip: 'no Scribe on the stack (it comes from the Twake workplace)'
  }
]
