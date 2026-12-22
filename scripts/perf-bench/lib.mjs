import { createRequire } from 'node:module'

import { PERSONALIZE_STEPS } from '../../src/domain/personalizedSteps.ts'

const require = createRequire(
  new URL('../../e2e/package.json', import.meta.url)
)
export const { chromium } = require('playwright-core')

export const APP = process.env.BENCH_APP_URL ?? 'http://127.0.0.1:3100'
export const VIEWPORT = { width: 1440, height: 900 }

export async function signIn(page, user = 'perf') {
  await page.context().addInitScript(
    ({ origin, steps }) => {
      if (location.origin !== origin) return
      localStorage.setItem('twake-chat.personalized', JSON.stringify(steps))
      localStorage.setItem(
        'twake-chat.notification-prompt-snoozed',
        String(Date.now() + 864e5)
      )
    },
    { origin: new URL(APP).origin, steps: PERSONALIZE_STEPS }
  )
  await page.goto(`${APP}/`)
  await page.getByLabel('Email Address').fill(`${user}@twake.test`)
  await page.getByLabel('Password').fill('password')
  await page.getByRole('button', { name: 'Login' }).click()
  await page.waitForURL(url => url.origin === new URL(APP).origin)
  await page.waitForSelector('[data-testid="room-row"]', { timeout: 60_000 })
}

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
