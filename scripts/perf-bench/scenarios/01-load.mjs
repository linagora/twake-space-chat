// Sign-in and the load of the app, from the navigation of the browser.
import { APP, signIn } from '../lib.mjs'

/** What a load paid, read in the page once the room list is there. */
const loadTimes = page =>
  page.evaluate(async () => {
    const until = async (read, timeout = 15_000) => {
      const startedAt = performance.now()
      while (performance.now() - startedAt < timeout) {
        const value = read()
        if (value !== undefined && value !== null && value !== false)
          return value
        await new Promise(resolve => requestAnimationFrame(resolve))
      }
      return -1
    }
    const mark = name => performance.getEntriesByName(name)[0]?.startTime
    const list = await until(() => mark('twake-chat:room-list'))
    const avatar = await until(() => {
      const image = [
        ...document.querySelectorAll('[data-testid="room-list"] img')
      ].find(img => img.complete && img.naturalWidth > 0)
      return image ? performance.now() : undefined
    }, 5000)
    let lcp = -1
    new PerformanceObserver(entries => {
      lcp = entries.getEntries().at(-1)?.startTime ?? lcp
    }).observe({ type: 'largest-contentful-paint', buffered: true })
    await new Promise(resolve => setTimeout(resolve, 500))
    const resources = performance.getEntriesByType('resource')
    return {
      list,
      avatar,
      lcp,
      fcp: mark('first-contentful-paint') ?? -1,
      jsKb:
        resources
          .filter(e => /\.js$/.test(e.name))
          .reduce((sum, e) => sum + e.encodedBodySize, 0) / 1024,
      requests: resources.length
    }
  })

const firstMessage = page =>
  page.evaluate(async () => {
    const startedAt = performance.now()
    while (performance.now() - startedAt < 15_000) {
      if (document.querySelector('[data-testid="message"]'))
        return performance.now()
      await new Promise(resolve => requestAnimationFrame(resolve))
    }
    return -1
  })

export const scenarios = [
  {
    group: 'App load',
    name: 'Sign in (new browser, from the SSO form sent to the room list)',
    runs: 5,
    async run(ctx) {
      const fresh = await ctx.fresh()
      try {
        // The clock starts in the SSO page, at the click that sends the form
        let sentAt = 0
        await fresh.page.exposeFunction('benchSent', at => {
          sentAt ||= at
        })
        await fresh.page.addInitScript(() => {
          addEventListener(
            'pointerdown',
            event => {
              if (event.target.closest('button'))
                window.benchSent(performance.timeOrigin + event.timeStamp)
            },
            true
          )
        })
        await signIn(fresh.page)
        const shownAt = await fresh.page.evaluate(
          () =>
            performance.timeOrigin +
            performance.getEntriesByName('twake-chat:room-list')[0].startTime
        )
        return { ms: shownAt - sentAt }
      } finally {
        await fresh.close()
      }
    }
  },
  {
    group: 'App load',
    name: 'Open the app (reload, signed in): room list shown',
    async run({ page }) {
      await page.goto(`${APP}/`)
      const times = await loadTimes(page)
      return {
        ms: times.list,
        timedOut: times.list < 0,
        also: [
          { name: 'Open the app: first contentful paint', ms: times.fcp },
          { name: 'Open the app: largest contentful paint', ms: times.lcp },
          {
            name: 'Open the app: first avatar image of the list',
            ms: times.avatar
          },
          {
            name: 'Open the app: JavaScript downloaded',
            ms: times.jsKb,
            unit: 'kB'
          },
          {
            name: 'Open the app: requests of the page',
            ms: times.requests,
            unit: 'requests'
          }
        ]
      }
    }
  },
  {
    group: 'App load',
    name: 'Open the app on a room link (reload): first message shown',
    async prepare(ctx) {
      await ctx.openRoom('Perf 5000')
      ctx.roomUrl = ctx.page.url()
    },
    async run(ctx) {
      await ctx.page.goto(`${APP}/`)
      await ctx.page.goto(ctx.roomUrl)
      const ms = await firstMessage(ctx.page)
      return { ms, timedOut: ms < 0 }
    }
  }
]
