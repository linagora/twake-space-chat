// The tools of the scenarios (scenarios/*.mjs): a signed-in page of the
// production image, and `measure`, which times one user action inside the
// page, never through the round trips of the driver (docs/performance.md).
import { createRequire } from 'node:module'

const require = createRequire(
  new URL('../../e2e/package.json', import.meta.url)
)
export const { chromium } = require('playwright-core')

export const APP = process.env.BENCH_APP_URL ?? 'http://127.0.0.1:3100'
export const VIEWPORT = { width: 1440, height: 900 }

/** Signs `user` in through the SSO of the stack (Dex), up to the room list. */
export async function signIn(page, user = 'perf') {
  // The dialog of the first visit (D261) would cover the screens
  await page.context().addInitScript(origin => {
    if (location.origin !== origin) return
    localStorage.setItem(
      'twake-chat.personalized',
      JSON.stringify([
        'density',
        'order',
        'theme',
        'seen-style',
        'composer',
        'align'
      ])
    )
  }, new URL(APP).origin)
  // A visit with no session goes straight to the SSO
  await page.goto(`${APP}/`)
  await page.getByLabel('Email Address').fill(`${user}@twake.test`)
  await page.getByLabel('Password').fill('password')
  await page.getByRole('button', { name: 'Login' }).click()
  await page.waitForURL(url => url.origin === new URL(APP).origin)
  await page.waitForSelector('[data-testid="room-row"]', { timeout: 60_000 })
}

/**
 * Runs inside the page. Arms a measure: the clock starts at the first trusted
 * pointer or key event that follows (its own timestamp, so the driver's delay
 * before it is not counted) and stops at the first frame where `done` holds.
 * `done` is one of:
 *   { appear: css }            an element matching, not there when armed, and drawn
 *   { text: css, has: string } an element matching whose text contains `has`
 *   { gone: css }              no element matching any more
 *   { more: css }              more elements matching than when armed
 *   { image: css }             an <img> or <video> matching, not there when armed, decoded
 *   { measure: name }          a performance measure / mark of that name, newer than the start
 * The long tasks (> 50 ms) from the start to 300 ms after the end are summed.
 */
function arm({ done, timeout, startNow }) {
  const all = css => [...document.querySelectorAll(css)]
  const isDrawn = el => el.getClientRects().length > 0
  const before = new WeakSet(
    all(done.appear ?? done.image ?? done.more ?? 'x-none')
  )
  const countBefore = done.more ? all(done.more).length : 0
  const isDone = startedAt => {
    if (done.appear)
      return all(done.appear).some(el => !before.has(el) && isDrawn(el))
    if (done.text)
      return all(done.text).some(
        el => isDrawn(el) && el.textContent.includes(done.has)
      )
    if (done.gone) return all(done.gone).every(el => !isDrawn(el))
    if (done.more) return all(done.more).length > countBefore
    if (done.image)
      return all(done.image).some(
        el =>
          !before.has(el) &&
          isDrawn(el) &&
          (el.tagName === 'VIDEO'
            ? el.readyState >= 2 || el.poster
            : el.complete && el.naturalWidth > 0)
      )
    if (done.measure)
      return performance
        .getEntriesByName(done.measure)
        .some(entry => entry.startTime + entry.duration >= startedAt)
    return false
  }
  let longTasksMs = 0
  const observer = new PerformanceObserver(list => {
    for (const entry of list.getEntries()) longTasksMs += entry.duration
  })
  observer.observe({ type: 'longtask' })
  window.__bench = new Promise(resolve => {
    const run = startedAt => {
      const tick = () => {
        const elapsed = performance.now() - startedAt
        if (isDone(startedAt) || elapsed > timeout) {
          // The frame after the one that holds the result: it is painted
          requestAnimationFrame(() => {
            const ms = performance.now() - startedAt
            setTimeout(() => {
              observer.disconnect()
              resolve({ ms, longTasksMs, timedOut: elapsed > timeout })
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
 * Times `act` (a real click or key of the driver) until `done` shows.
 * `{ ms, longTasksMs, timedOut }`; a timeout is a failure of the action.
 */
export async function measure(
  page,
  act,
  done,
  { timeout = 15_000, startNow = false } = {}
) {
  await page.evaluate(arm, { done, timeout, startNow })
  await act()
  return page.evaluate(() => window.__bench)
}

/** Waits until the page is quiet: no long task for `quietMs`. */
export async function settle(page, quietMs = 500) {
  await page.evaluate(
    quietMs =>
      new Promise(resolve => {
        let timer = setTimeout(resolve, quietMs)
        const observer = new PerformanceObserver(() => {
          clearTimeout(timer)
          timer = setTimeout(() => {
            observer.disconnect()
            resolve()
          }, quietMs)
        })
        observer.observe({ type: 'longtask' })
        setTimeout(() => {
          observer.disconnect()
          resolve()
        }, 5000)
      }),
    quietMs
  )
}

/** The row of the room list named `name` (scrolled to: far rows are not laid out). */
export async function roomRow(page, name) {
  const row = page
    .locator('[data-testid="room-row"]')
    .filter({ has: page.getByText(name, { exact: true }) })
    .first()
  try {
    await row.scrollIntoViewIfNeeded({ timeout: 15_000 })
  } catch (error) {
    const rows = await page.locator('[data-testid="room-row"]').count()
    throw new Error(
      `no room row named « ${name} » (${rows} rows in the list, at ${page.url()}): ${String(error).split('\n')[0]}`,
      { cause: error }
    )
  }
  return row
}

/** Opens the room `name` from the list, unmeasured, and waits for it to be quiet. */
export async function openRoom(page, name) {
  await (await roomRow(page, name)).click()
  await page.waitForSelector('[data-testid="timeline"]', { timeout: 30_000 })
  await settle(page)
}

export const quantile = (values, q) => {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))] ?? 0
}
export const mean = values =>
  values.reduce((a, b) => a + b, 0) / (values.length || 1)

/**
 * The page as a new visit sees it, then (`room`) a room opened. Waits until
 * the page is 7 s old, so that the idle prefetch of the lazy chunks
 * (`prefetchPanels`, at most 5 s after mount) has run: every run starts after
 * it. `cold` empties the HTTP cache and the cache of the service worker first.
 */
export async function newPageLoad(page, { cold = false, room } = {}) {
  if (cold) {
    const session = await page.context().newCDPSession(page)
    await session.send('Network.clearBrowserCache')
    await session.send('Storage.clearDataForOrigin', {
      origin: new URL(APP).origin,
      storageTypes: 'cache_storage'
    })
    await session.detach()
  }
  await page.goto(`${APP}/`)
  await page.waitForSelector('[data-testid="room-row"]', { timeout: 60_000 })
  await page.waitForFunction(() => performance.now() > 7000, undefined, {
    timeout: 30_000
  })
  await settle(page)
  if (room) await openRoom(page, room)
}
