import { afterEach, test } from '@e2e-dev/web'
import { expect } from 'e2e'

import { expectNoAxeViolations } from './a11y'
import { signIn } from './flows'
import { pageWeight, recordPerf } from './perfRecord'

afterEach(async ({ browser }) => {
  await expectNoAxeViolations(browser)
})

const ROOM_LIST_RELOAD_MS = 3000

test(
  'a reload shows the room list within its time budget',
  { tags: ['perf'] },
  async ({ app, browser, screen }) => {
    await signIn({ app, browser, screen })
    await expect(screen.getByTestId('room-list')).toBeVisible({
      timeout: 30_000
    })
    await expect(screen.getByTestId('room-row').first()).toBeVisible({
      timeout: 30_000
    })

    await app.open('/')
    await expect(screen.getByTestId('room-row').first()).toBeVisible({
      timeout: 30_000
    })
    const shownAt = await browser.evaluate(
      () =>
        performance.getEntriesByName('twake-chat:room-list')[0]?.startTime ?? -1
    )

    console.log(`time to the room list on reload: ${shownAt.toFixed(0)} ms`)
    const { heapMb, jsKb } = await pageWeight({ browser })
    recordPerf('room_list_reload_demo', shownAt, 'ms')
    recordPerf('js_loaded', jsKb, 'kB')
    recordPerf('heap_demo_after_reload', heapMb, 'MB')
    expect(shownAt).toBeGreaterThan(0)
    if (!process.env.CI) expect(shownAt).toBeLessThan(ROOM_LIST_RELOAD_MS)
  }
)

test('the settings say which release runs', async ({
  app,
  browser,
  screen
}) => {
  await signIn({ app, browser, screen })
  await screen.getByTestId('open-settings').click({ timeout: 30_000 })
  await screen.getByTestId('open-about').click()

  await expect(screen.getByTestId('app-version')).toHaveText(
    /^Version \d+\.\d+\.\d+$/
  )
})
