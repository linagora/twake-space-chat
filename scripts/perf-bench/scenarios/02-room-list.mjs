// The room list, its search and quick switcher, and the moves between the
// screens of the frame (bottom bar, help, account). Also the helpers shared
// with 03-room-open.mjs and 04-timeline.mjs (this file is the one they import).
const ROWS = '[data-testid="room-row"]'
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Runs inside the page: `arm` of lib.mjs with more kinds of "done", and a
 * second clock. The clock starts at the first trusted pointer or key event
 * (startNow: now) and stops at the first frame where `done` holds:
 *   { appear: css }           a new drawn element (as lib.mjs)
 *   { image: css }            a new decoded <img> or <video> (as lib.mjs)
 *   { measure: name }         a performance measure newer than the start (as lib.mjs)
 *   { gone: css }             no drawn element matching any more (as lib.mjs)
 *   { more: css }             more elements matching than when armed (as lib.mjs)
 *   { changed: css }          what the matching elements show differs from when armed
 *   { count: css, atLeast }   at least that many drawn matching elements
 *   { inView: css, has }      an element matching, with that text, inside the window
 *   { appear: css, none: css } a new drawn element and no drawn element of `none`
 * `done.first` (a css) is a second clock: when a new drawn element of it
 * appears, `firstMs` comes back with the result (-1 if it never did).
 */
function armCustom({ done, timeout, startNow }) {
  const drawn = css =>
    [...document.querySelectorAll(css)].filter(
      el => el.getClientRects().length > 0
    )
  // The count and the first 25 of them: a filter, a query, a page of history
  const signature = css => {
    const els = [...document.querySelectorAll(css)]
    return `${els.length}|${els
      .slice(0, 25)
      .map(el => el.textContent.slice(0, 30))
      .join('|')}`
  }
  const known = css =>
    new WeakSet(css ? [...document.querySelectorAll(css)] : [])
  const before = known(done.appear ?? done.image)
  const beforeFirst = known(done.first)
  const countBefore = done.more
    ? document.querySelectorAll(done.more).length
    : 0
  const beforeSignature = done.changed ? signature(done.changed) : ''
  const isLoaded = el =>
    el.tagName === 'VIDEO'
      ? el.readyState >= 2 || el.poster
      : el.complete && el.naturalWidth > 0
  const isDone = startedAt => {
    if (done.appear) {
      const fresh = drawn(done.appear).some(el => !before.has(el))
      return fresh && (!done.none || drawn(done.none).length === 0)
    }
    if (done.image)
      return drawn(done.image).some(el => !before.has(el) && isLoaded(el))
    if (done.measure)
      return performance
        .getEntriesByName(done.measure)
        .some(entry => entry.startTime + entry.duration >= startedAt)
    if (done.gone) return drawn(done.gone).length === 0
    if (done.more)
      return document.querySelectorAll(done.more).length > countBefore
    if (done.changed) return signature(done.changed) !== beforeSignature
    if (done.count) return drawn(done.count).length >= done.atLeast
    if (done.inView)
      return drawn(done.inView).some(el => {
        const box = el.getBoundingClientRect()
        return (
          el.textContent.includes(done.has) &&
          box.top >= 0 &&
          box.bottom <= window.innerHeight
        )
      })
    return false
  }
  let longTasksMs = 0
  const observer = new PerformanceObserver(list => {
    for (const entry of list.getEntries()) longTasksMs += entry.duration
  })
  observer.observe({ type: 'longtask' })
  window.__bench = new Promise(resolve => {
    const run = startedAt => {
      let firstMs = -1
      const tick = () => {
        const elapsed = performance.now() - startedAt
        if (
          done.first &&
          firstMs < 0 &&
          drawn(done.first).some(el => !beforeFirst.has(el))
        )
          firstMs = elapsed
        if (isDone(startedAt) || elapsed > timeout) {
          requestAnimationFrame(() => {
            const ms = performance.now() - startedAt
            setTimeout(() => {
              observer.disconnect()
              resolve({ ms, firstMs, longTasksMs, timedOut: elapsed > timeout })
            }, 300)
          })
        } else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }
    if (startNow) return run(performance.now())
    const onEvent = event => {
      if (!event.isTrusted) return
      for (const type of ['pointerdown', 'keydown'])
        removeEventListener(type, onEvent, true)
      run(event.timeStamp)
    }
    for (const type of ['pointerdown', 'keydown'])
      addEventListener(type, onEvent, true)
  })
}

/**
 * Times `act` (a real click or key) until `done` shows (see armCustom);
 * `{ ms, firstMs, longTasksMs, timedOut }`. What `lib.mjs` measures, and more.
 */
export async function timed(
  ctx,
  act,
  done,
  { timeout = 15_000, startNow = false } = {}
) {
  await ctx.page.evaluate(armCustom, { done, timeout, startNow })
  await act()
  return ctx.page.evaluate(() => window.__bench)
}

/** The room is in the list of the account (the list fills in for seconds after a load). */
export async function needRoom(ctx, name) {
  const row = ctx.page
    .locator(ROWS)
    .filter({ has: ctx.page.getByText(name, { exact: true }) })
  await row
    .first()
    .waitFor({ timeout: 30_000 })
    .catch(() => {
      throw new Error(`the room « ${name} » is not in the list (not seeded?)`)
    })
}

/**
 * Frame times while the driver wheels over `selector` for `ms`: the slowest
 * frame is the result, the dropped frames (> 33 ms) and the rate come with it.
 */
export async function scrollFrames(
  page,
  selector,
  { ms = 3000, deltaY = 100, label = 'Scroll' } = {}
) {
  await page.evaluate(
    ms =>
      (window.__frames = new Promise(resolve => {
        let longTasksMs = 0
        const observer = new PerformanceObserver(list => {
          for (const entry of list.getEntries()) longTasksMs += entry.duration
        })
        observer.observe({ type: 'longtask' })
        const gaps = []
        const startedAt = performance.now()
        let last = startedAt
        const tick = now => {
          gaps.push(now - last)
          last = now
          if (now - startedAt < ms) return requestAnimationFrame(tick)
          // the long tasks arrive a moment after they end
          setTimeout(() => {
            observer.disconnect()
            resolve({ gaps, longTasksMs, seconds: (now - startedAt) / 1000 })
          }, 300)
        }
        requestAnimationFrame(tick)
      })),
    ms
  )
  const box = await page.locator(selector).first().boundingBox()
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  const end = Date.now() + ms
  while (Date.now() < end) {
    await page.mouse.wheel(0, deltaY)
    await sleep(8)
  }
  const { gaps, longTasksMs, seconds } = await page.evaluate(
    () => window.__frames
  )
  // the first gap holds the start of the monitor, not a frame
  const frames = gaps.slice(1)
  return {
    ms: Math.max(...frames),
    longTasksMs,
    also: [
      {
        name: `${label}: dropped frames`,
        ms: frames.filter(gap => gap > 33.4).length,
        unit: 'frames'
      },
      {
        name: `${label}: frames per second`,
        ms: frames.length / seconds,
        unit: 'fps'
      }
    ]
  }
}

const scrollTo = (page, selector, where) =>
  page.evaluate(
    ([selector, where]) => {
      const el = document.querySelector(selector)
      if (el) el.scrollTop = where === 'end' ? el.scrollHeight : 0
    },
    [selector, where]
  )

const chip = (name, testid) => ({
  group: 'Room list',
  name: `Filter chip « ${name} »`,
  async run(ctx) {
    const button = ctx.page.getByTestId(testid)
    return timed(ctx, () => button.click(), { changed: ROWS })
  },
  async reset(ctx) {
    await ctx.page.getByTestId('room-view-all').click()
    await ctx.settle(300)
  }
})

const search = ctx => ctx.page.getByTestId('room-list-search')

const clearSearch = async ctx => {
  await search(ctx).fill('')
  await ctx.settle(300)
}

const openSwitcher = async ctx => {
  await ctx.page.keyboard.press('ControlOrMeta+k')
  await ctx.page.getByTestId('switcher-input').waitFor()
  await ctx.settle(300)
}

const closeMenu = async ctx => {
  await ctx.page.keyboard.press('Escape')
  await ctx.settle(300)
}

/** A button of the frame opens a dialog or a menu: the click, to what appears. */
const opens = (group, name, { open, click, appear, close = closeMenu }) => ({
  group,
  name,
  async prepare(ctx) {
    await open?.(ctx)
    // warm: the first open loads the chunk of the dialog
    await click(ctx).click()
    await ctx.page.waitForSelector(appear)
    await close(ctx)
  },
  async run(ctx) {
    const target = click(ctx)
    return ctx.measure(() => target.click(), { appear }, { timeout: 10_000 })
  },
  reset: close
})

/** A dialog behind the help menu: the menu is opened before every run, the click on its item is measured. */
const helpDialog = (name, item, dialog) => ({
  group: 'App navigation',
  name,
  async prepare(ctx) {
    await ctx.page.getByTestId('app-bar-help').click()
    await ctx.page.getByTestId(item).click()
    await ctx.page.waitForSelector(`[data-testid="${dialog}"]`)
    await closeMenu(ctx)
  },
  async run(ctx) {
    await ctx.page.getByTestId('app-bar-help').click()
    await ctx.page.waitForSelector(`[data-testid="${item}"]`)
    const target = ctx.page.getByTestId(item)
    return ctx.measure(
      () => target.click(),
      { appear: `[data-testid="${dialog}"]` },
      { timeout: 10_000 }
    )
  },
  reset: closeMenu
})

const nav = (name, testid, appear, back = 'nav-chat') => ({
  group: 'App navigation',
  name,
  async prepare(ctx) {
    await ctx.page.getByTestId(testid).click()
    await ctx.page.waitForSelector(appear)
    await ctx.page.getByTestId(back).click()
    await ctx.settle(300)
  },
  async run(ctx) {
    const button = ctx.page.getByTestId(testid)
    return ctx.measure(() => button.click(), { appear }, { timeout: 15_000 })
  },
  async reset(ctx) {
    await ctx.page.getByTestId(back).click()
    await ctx.page.waitForSelector('[data-testid="room-list"]')
    await ctx.settle(300)
  }
})

export const scenarios = [
  chip('Unread', 'room-view-unread'),
  chip('Broadcast', 'room-view-broadcasts'),
  chip('Direct', 'room-view-directs'),
  chip('Spaces', 'room-view-spaces'),
  chip('Favourites', 'room-view-favourites'),
  {
    group: 'Room list',
    name: 'Filter chip « All » (back from Favourites)',
    async prepare(ctx) {
      await ctx.page.getByTestId('room-view-favourites').click()
      await ctx.settle(300)
    },
    async run(ctx) {
      const button = ctx.page.getByTestId('room-view-all')
      return timed(ctx, () => button.click(), { changed: ROWS })
    },
    async reset(ctx) {
      await ctx.page.getByTestId('room-view-favourites').click()
      await ctx.settle(300)
    }
  },
  {
    group: 'Room list',
    name: 'Filter chips: arrow « More filters » scrolls the row',
    async prepare(ctx) {
      await ctx.page.getByTestId('room-view-more').waitFor({ timeout: 10_000 })
    },
    async run(ctx) {
      const button = ctx.page.getByTestId('room-view-more')
      return ctx.measure(
        () => button.click(),
        { appear: '[data-testid="room-view-back"]' },
        { timeout: 10_000 }
      )
    },
    async reset(ctx) {
      await ctx.page.getByTestId('room-view-back').click()
      await ctx.page.getByTestId('room-view-more').waitFor()
      await ctx.settle(500)
    }
  },
  {
    group: 'Room list',
    name: 'Filter chip of a folder',
    skip: 'the account has no folder (creating one would change its account data)'
  },
  {
    group: 'Room list',
    name: 'Search the list: a name typed (last key of « Channel 299 »)',
    async prepare(ctx) {
      await search(ctx).click()
      await ctx.page.keyboard.type('Channel 29')
      await ctx.settle(500)
      await clearSearch(ctx)
    },
    async run(ctx) {
      await search(ctx).click()
      await ctx.page.keyboard.type('Channel 29')
      await ctx.settle(500)
      return timed(ctx, () => ctx.page.keyboard.press('9'), {
        changed: `${ROWS}, [data-testid="contact-row"]`
      })
    },
    reset: clearSearch
  },
  {
    group: 'Room list',
    name: 'Search the list: first key (query goes from empty to « C »)',
    async prepare(ctx) {
      await search(ctx).click()
      await ctx.page.keyboard.type('C')
      await ctx.settle(500)
      await clearSearch(ctx)
    },
    async run(ctx) {
      await search(ctx).click()
      return timed(ctx, () => ctx.page.keyboard.press('C'), { changed: ROWS })
    },
    reset: clearSearch
  },
  {
    group: 'Room list',
    name: 'Search the list: words of a message (rows of messages, local index)',
    async prepare(ctx) {
      // The index holds what this device has read: the last messages of a room
      await ctx.openRoom('Perf 5000')
      await search(ctx).click()
      await ctx.page.keyboard.type('Message 499')
      await ctx.page.waitForSelector('[data-testid="message-row"]', {
        timeout: 20_000
      })
      await clearSearch(ctx)
    },
    async run(ctx) {
      await search(ctx).click()
      await ctx.page.keyboard.type('Message 499')
      await ctx.page.waitForSelector('[data-testid="message-row"]', {
        timeout: 20_000
      })
      await ctx.settle(500)
      return timed(ctx, () => ctx.page.keyboard.press('9'), {
        changed: '[data-testid="message-row"]'
      })
    },
    reset: clearSearch
  },
  {
    group: 'Room list',
    name: 'Quick switcher: open (Mod+K)',
    async prepare(ctx) {
      await openSwitcher(ctx)
      await closeMenu(ctx)
    },
    async run(ctx) {
      return ctx.measure(
        () => ctx.page.keyboard.press('ControlOrMeta+k'),
        { appear: '[data-testid="switcher-input"]' },
        { timeout: 10_000 }
      )
    },
    reset: closeMenu
  },
  {
    group: 'Room list',
    name: 'Quick switcher: a key typed (options of « Channel 15 »)',
    async prepare(ctx) {
      await openSwitcher(ctx)
    },
    async run(ctx) {
      const input = ctx.page.getByTestId('switcher-input')
      await input.fill('Channel 1')
      await ctx.settle(500)
      return timed(ctx, () => ctx.page.keyboard.press('5'), {
        changed: '[data-testid="switcher-option"]'
      })
    },
    async reset(ctx) {
      await ctx.page.getByTestId('switcher-input').fill('')
      await ctx.settle(300)
    }
  },
  {
    group: 'Room list',
    name: 'Quick switcher: Enter opens the room (first message shown)',
    async prepare(ctx) {
      await needRoom(ctx, 'Perf 5000')
    },
    async run(ctx) {
      await openSwitcher(ctx)
      await ctx.page.getByTestId('switcher-input').fill('Perf 5000')
      await ctx.page.getByTestId('switcher-option').first().waitFor()
      await ctx.settle(500)
      const out = await ctx.measure(
        () => ctx.page.keyboard.press('Enter'),
        { appear: '[data-testid="message"]' },
        { timeout: 30_000 }
      )
      return out
    },
    async reset(ctx) {
      // another room, so that the next run draws its messages again
      await ctx.openRoom('Channel 150')
    }
  },
  opens('Room list', 'Public rooms: open the dialog', {
    click: ctx => ctx.page.getByTestId('browse-public-rooms'),
    appear: '[data-testid="public-rooms-dialog"]'
  }),
  {
    group: 'Room list',
    name: 'Public rooms: the first row of the directory (after the dialog opens)',
    async prepare(ctx) {
      await ctx.page.getByTestId('browse-public-rooms').click()
      await ctx.page.waitForSelector('[data-testid="public-rooms-dialog"]')
      // a directory with nothing public is a skipped row, not a failure of the app
      const found = await ctx.page
        .waitForSelector('[data-testid="public-room-row"]', { timeout: 10_000 })
        .catch(() => null)
      if (!found)
        throw new Error('the directory lists no public room on this stack')
      await closeMenu(ctx)
    },
    async run(ctx) {
      const button = ctx.page.getByTestId('browse-public-rooms')
      return ctx.measure(
        () => button.click(),
        { appear: '[data-testid="public-room-row"]' },
        { timeout: 15_000 }
      )
    },
    reset: closeMenu
  },
  {
    group: 'Room list',
    name: 'Invitation from another server: Join / Decline',
    skip: 'one homeserver only: an invitation from another server cannot be sent (D556)'
  },
  {
    group: 'Room list',
    name: 'Row menu (right click on a room)',
    async prepare(ctx) {
      const row = await ctx.roomRow('Channel 150')
      await row.click({ button: 'right' })
      await ctx.page.waitForSelector('[role="menu"]')
      await closeMenu(ctx)
    },
    async run(ctx) {
      const row = await ctx.roomRow('Channel 150')
      return ctx.measure(
        () => row.click({ button: 'right' }),
        { appear: '[role="menu"]' },
        { timeout: 10_000 }
      )
    },
    reset: closeMenu
  },
  {
    group: 'Room list',
    name: 'Select rooms: « Select » of the row menu to the selection bar',
    async prepare(ctx) {
      const row = await ctx.roomRow('Channel 150')
      await row.click({ button: 'right' })
      await ctx.page.getByTestId('select-rooms').click()
      await ctx.page.waitForSelector('[data-testid="room-selection-bar"]')
      await closeMenu(ctx)
    },
    async run(ctx) {
      const row = await ctx.roomRow('Channel 150')
      await row.click({ button: 'right' })
      await ctx.page.waitForSelector('[data-testid="select-rooms"]')
      const item = ctx.page.getByTestId('select-rooms')
      return ctx.measure(
        () => item.click(),
        { appear: '[data-testid="room-selection-bar"]' },
        { timeout: 10_000 }
      )
    },
    reset: closeMenu
  },
  {
    group: 'Room list',
    name: 'Select rooms: tick another room (count changes)',
    async prepare(ctx) {
      const row = await ctx.roomRow('Channel 150')
      await row.click({ button: 'right' })
      await ctx.page.getByTestId('select-rooms').click()
      await ctx.page.waitForSelector('[data-testid="room-selection-bar"]')
    },
    async run(ctx, i) {
      const row = await ctx.roomRow(`Channel ${151 + (i % 5)}`)
      return timed(ctx, () => row.click(), {
        changed: '[data-testid="room-selection-count"]'
      })
    },
    async reset(ctx, i) {
      const row = await ctx.roomRow(`Channel ${151 + (i % 5)}`)
      await row.click()
      await ctx.settle(300)
    }
  },
  {
    group: 'Room list',
    name: 'Space landing: open « Perf space »',
    async prepare(ctx) {
      await needRoom(ctx, 'Perf space')
    },
    async run(ctx) {
      const row = await ctx.roomRow('Perf space')
      return ctx.measure(
        () => row.click(),
        { appear: '[data-testid="space-landing"]' },
        { timeout: 15_000 }
      )
    },
    async reset(ctx) {
      await ctx.openRoom('Channel 150')
    }
  },
  {
    group: 'Room list',
    name: 'Space landing: its channels listed',
    async prepare(ctx) {
      await needRoom(ctx, 'Perf space')
    },
    async run(ctx) {
      const row = await ctx.roomRow('Perf space')
      return ctx.measure(
        () => row.click(),
        { appear: '[data-testid="space-channels"]' },
        { timeout: 15_000 }
      )
    },
    async reset(ctx) {
      await ctx.openRoom('Channel 150')
    }
  },
  {
    group: 'Room list',
    name: 'Voice room: join by its row',
    skip: 'the seed has no voice room (typed in its m.room.create) and no LiveKit client in the bench'
  },
  {
    group: 'Room list',
    name: 'Assistant room pinned at the top',
    skip: 'no assistant harness on the stack'
  },
  {
    group: 'Room list',
    name: 'New folder page (Settings, Folders, New folder)',
    async prepare(ctx) {
      await ctx.page.goto(`${ctx.app}/settings/folders`)
      await ctx.page.waitForSelector('[data-testid="folder-new"]')
      await ctx.settle(500)
      await ctx.page.getByTestId('folder-new').click()
      await ctx.page.waitForSelector('[data-testid="folder-page"]')
      await ctx.page.goBack()
      await ctx.page.waitForSelector('[data-testid="folder-new"]')
      await ctx.settle(300)
    },
    async run(ctx) {
      const button = ctx.page.getByTestId('folder-new')
      return ctx.measure(
        () => button.click(),
        { appear: '[data-testid="folder-page"]' },
        { timeout: 15_000 }
      )
    },
    async reset(ctx) {
      await ctx.page.goBack()
      await ctx.page.waitForSelector('[data-testid="folder-new"]')
      await ctx.settle(300)
    }
  },
  {
    group: 'Room list',
    name: 'Reload: all 300+ rooms of the list in (from the navigation)',
    runs: 5,
    async run(ctx) {
      await ctx.page.goto(`${ctx.app}/`)
      // performance.now() counts from the navigation: no driver delay in it
      const ms = await ctx.page.evaluate(async () => {
        const startedAt = performance.now()
        while (performance.now() - startedAt < 60_000) {
          if (
            document.querySelectorAll('[data-testid="room-row"]').length >= 318
          )
            return performance.now()
          await new Promise(resolve => requestAnimationFrame(resolve))
        }
        return -1
      })
      return { ms, timedOut: ms < 0 }
    }
  },
  {
    group: 'Room list',
    name: 'Scroll the list to its end (3 s of wheel): slowest frame',
    runs: 5,
    async prepare(ctx) {
      await ctx.page.waitForSelector(ROWS)
    },
    run: ctx =>
      scrollFrames(ctx.page, '[data-testid="room-list"]', {
        label: 'Scroll the room list'
      }),
    reset: ctx => scrollTo(ctx.page, '[data-testid="room-list"]', 'top')
  },
  {
    group: 'Room list',
    name: 'Scroll the list to the last room (jump to the end, last row drawn with its name)',
    async prepare(ctx) {
      // the list fills in for seconds after a load: its last row is the last once it is whole
      await ctx.page.waitForFunction(
        () =>
          document.querySelectorAll('[data-testid="room-row"]').length >= 318,
        null,
        { timeout: 60_000 }
      )
      ctx.lastRoom = await ctx.page.evaluate(() => {
        const names = document.querySelectorAll(
          '[data-testid="room-row"] [data-testid="room-name"]'
        )
        return names[names.length - 1].textContent
      })
    },
    async run(ctx) {
      await scrollTo(ctx.page, '[data-testid="room-list"]', 'top')
      await ctx.settle(300)
      return timed(
        ctx,
        () => scrollTo(ctx.page, '[data-testid="room-list"]', 'end'),
        { inView: `${ROWS} [data-testid="room-name"]`, has: ctx.lastRoom },
        { startNow: true, timeout: 10_000 }
      )
    },
    reset: ctx => scrollTo(ctx.page, '[data-testid="room-list"]', 'top')
  },
  nav(
    'Bottom bar: Chat to Contacts',
    'nav-contacts',
    '[data-testid="contacts"]'
  ),
  nav(
    'Bottom bar: Chat to Activity',
    'nav-activity',
    '[data-testid="activity"]'
  ),
  nav(
    'Bottom bar: Chat to Settings',
    'open-settings',
    '[data-testid="open-notifications"]'
  ),
  {
    group: 'App navigation',
    name: 'Bottom bar: Contacts back to Chat (room list)',
    async prepare(ctx) {
      await ctx.page.getByTestId('nav-contacts').click()
      await ctx.page.waitForSelector('[data-testid="contacts"]')
      await ctx.settle(300)
    },
    async run(ctx) {
      const button = ctx.page.getByTestId('nav-chat')
      return ctx.measure(
        () => button.click(),
        { gone: '[data-testid="contacts"]' },
        { timeout: 15_000 }
      )
    },
    async reset(ctx) {
      await ctx.page.getByTestId('nav-contacts').click()
      await ctx.page.waitForSelector('[data-testid="contacts"]')
      await ctx.settle(300)
    }
  },
  opens('App navigation', 'Help menu: open', {
    click: ctx => ctx.page.getByTestId('app-bar-help'),
    appear: '[data-testid="help-shortcuts"]'
  }),
  helpDialog(
    'Help menu: Keyboard shortcuts dialog',
    'help-shortcuts',
    'shortcuts-dialog'
  ),
  helpDialog('Help menu: About dialog', 'help-about', 'about-dialog'),
  opens('App navigation', 'Account menu: open', {
    click: ctx => ctx.page.getByTestId('app-bar-account'),
    appear: '[data-testid="account-identity"]'
  })
]
