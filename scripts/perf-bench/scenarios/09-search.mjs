// Search in a room: « Perf 5000 » (5 000 clear messages, every 100th holds
// « quarterly budget »). The local index only holds what the device has read
// (D21), so `prepare` pages back first, as perf-large.e2e.ts does.
const ROOM = 'Perf 5000'
const QUERY = 'quarterly budget'
const PAGES_BACK = 10

const panel = page => page.getByTestId('info-panel')

/** The room opened, ten pages of history read, the info pane on the search. */
async function toSearch(ctx) {
  const { page } = ctx
  await ctx.openRoom(ROOM)
  const older = page.getByRole('button', { name: 'Load earlier messages' })
  for (let i = 0; i < PAGES_BACK; i += 1) {
    const before = await page.getByTestId('message').count()
    await older.click()
    await page.waitForFunction(
      before =>
        document.querySelectorAll('[data-testid="message"]').length > before,
      before,
      { timeout: 30_000 }
    )
  }
  await ctx.settle()
  await page.getByTestId('pane-title-button').click({ timeout: 30_000 })
  await page.getByTestId('info-panel').waitFor()
  await ctx.settle()
}

const openSearch = async ctx => {
  await panel(ctx.page).getByTestId('info-search').click()
  await ctx.page.getByTestId('room-search').waitFor()
}

/** Types the query and waits for the index to be ready: one unmeasured search. */
async function warmSearch(ctx, query = QUERY) {
  const input = ctx.page.getByTestId('room-search')
  await input.fill(query)
  await input.press('Enter')
  await ctx.page.waitForSelector(
    '[data-testid="search-result"], [data-testid="search-empty"]',
    { timeout: 30_000 }
  )
  await input.fill('')
}

const searching = {
  group: 'Search in a room',
  async prepare(ctx) {
    await toSearch(ctx)
    await openSearch(ctx)
    await warmSearch(ctx)
  }
}

export const scenarios = [
  {
    group: 'Search in a room',
    name: 'Open the search of the room (Search tile of the info)',
    async prepare(ctx) {
      await toSearch(ctx)
    },
    run: ctx =>
      ctx.measure(() => panel(ctx.page).getByTestId('info-search').click(), {
        appear: '[data-testid="room-search"]'
      }),
    reset: ctx => ctx.page.getByTestId('search-back').click()
  },
  {
    ...searching,
    name: 'Search « quarterly budget » (5 000-message room): first result shown',
    run: async ctx => {
      const input = ctx.page.getByTestId('room-search')
      await input.fill(QUERY)
      return ctx.measure(() => input.press('Enter'), {
        appear: '[data-testid="search-result"]'
      })
    },
    reset: ctx => ctx.page.getByTestId('room-search').fill('')
  },
  {
    ...searching,
    name: 'Search a word that is nowhere: « no result » shown',
    run: async ctx => {
      const input = ctx.page.getByTestId('room-search')
      await input.fill('zzqqxxnothere')
      return ctx.measure(() => input.press('Enter'), {
        appear: '[data-testid="search-empty"]'
      })
    },
    reset: ctx => ctx.page.getByTestId('room-search').fill('')
  },
  {
    ...searching,
    name: 'Open a search result: the room jumps to the message',
    async prepare(ctx) {
      await searching.prepare(ctx)
    },
    run: async ctx => {
      const input = ctx.page.getByTestId('room-search')
      await input.fill(QUERY)
      await input.press('Enter')
      const results = ctx.page.getByTestId('search-result')
      await results.first().waitFor()
      // The match shown at once is no jump: click the farthest one from it
      const shown = (
        await ctx.page
          .getByTestId('search-match-position')
          .textContent()
          .catch(() => '')
      ).match(/(\d+) of (\d+)/)
      const target =
        shown && shown[1] === shown[2] ? results.first() : results.last()
      return ctx.measure(() => target.click(), {
        appear: '[data-testid="message"][data-highlighted="true"]'
      })
    },
    async reset(ctx) {
      const { page } = ctx
      await page.getByTestId('search-match-close').click()
      await page.getByTestId('pane-title-button').click()
      await openSearch(ctx)
      await page.getByTestId('room-search').fill('')
    }
  },
  {
    group: 'Search in a room',
    name: 'Advanced search panel (author, date, files)',
    skip: 'hidden in the app (SHOWS_ADVANCED = false in RoomSearch.tsx)'
  }
]
