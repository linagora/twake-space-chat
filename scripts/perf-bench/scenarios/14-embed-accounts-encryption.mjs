// Embed, several accounts, encryption screens and what the Twake platform
// brings (inventory section M and what the stack does not hold).
import { APP } from '../lib.mjs'
import { writeRoomId } from './11-create-contacts-activity.mjs'

const HOMESERVER = 'http://127.0.0.1:8008'
const SECOND = 'load001'

/** The first message of the page, from the navigation (in the page, not the driver). */
const firstMessage = page =>
  page.evaluate(async () => {
    const startedAt = performance.now()
    while (performance.now() - startedAt < 20_000) {
      if (document.querySelector('[data-testid="message"]'))
        return performance.now()
      await new Promise(resolve => requestAnimationFrame(resolve))
    }
    return -1
  })

/**
 * The well-known of the stack names localhost, the page signed in on
 * 127.0.0.1: both accounts must reach the same homeserver URL (multi-account.e2e).
 */
const routeWellKnown = page =>
  page.route(`${HOMESERVER}/.well-known/matrix/client`, route =>
    route.fulfill({
      status: 200,
      headers: { 'access-control-allow-origin': '*' },
      json: { 'm.homeserver': { base_url: HOMESERVER } }
    })
  )

const openMenu = async page => {
  await page.getByTestId('app-bar-account').click()
  await page.getByTestId('account-identity').waitFor({ timeout: 15_000 })
}

/** The bench ends signed in as `perf` only: any added account signs out. */
async function removeExtraAccounts(page) {
  await openMenu(page)
  await page.waitForTimeout(400)
  const other = page.getByTestId('account-switch').filter({ hasText: SECOND })
  if ((await other.count()) === 0) {
    await page.keyboard.press('Escape')
    await page.waitForTimeout(300)
    return
  }
  // The account to remove on screen, then « Sign out » of Settings › Accounts
  await other.click()
  await page.waitForTimeout(1500)
  await page.getByTestId('open-settings').click()
  await page.getByTestId('open-accounts').click()
  await page.getByTestId('accounts-sign-out').click({ timeout: 15_000 })
  await page.getByTestId('room-list').waitFor({ timeout: 30_000 })
  await page.waitForTimeout(1000)
  await openMenu(page)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
}

/** The add-account dialog through the form of the password, down to its last click. */
async function fillAddAccount(page) {
  await openMenu(page)
  await page.getByTestId('add-account').click()
  await page.getByTestId('add-account-server').fill(HOMESERVER)
  await page.getByTestId('add-account-continue').click()
  await page.getByTestId('add-account-user').waitFor({ timeout: 30_000 })
  await page.getByTestId('add-account-user').fill(SECOND)
  await page.getByTestId('add-account-password').fill('password')
}

const accountScenario = (name, runs, extra) => ({
  group: 'Several accounts',
  name,
  runs,
  async prepare(ctx) {
    await routeWellKnown(ctx.page)
    await removeExtraAccounts(ctx.page)
    await extra.prepare?.(ctx)
  },
  run: extra.run,
  async reset(ctx, i) {
    await extra.reset?.(ctx, i)
    // Alone again at the end, the route out
    if (i === runs - 1) {
      await removeExtraAccounts(ctx.page)
      await ctx.page
        .unroute(`${HOMESERVER}/.well-known/matrix/client`)
        .catch(() => {})
    }
  }
})

export const scenarios = [
  {
    group: 'Embed',
    name: 'Open /embed/rooms/<id> directly in the page (not framed): first message shown',
    runs: 5,
    async prepare() {
      await writeRoomId()
    },
    async run({ page }) {
      await page.goto(
        `${APP}/embed/rooms/${encodeURIComponent(await writeRoomId())}`
      )
      const ms = await firstMessage(page)
      return { ms, timedOut: ms < 0 }
    },
    reset: ({ page }) => page.goto(`${APP}/`)
  },
  {
    group: 'Embed',
    name: 'Open the Chat tab of Twake Space (the framed case)',
    skip: 'the frame needs TWAKE_SPACE_URL set to an origin that frames it, and the container of the bench has none (the CSP refuses every other parent)',
    run: () => ({})
  },
  accountScenario('Open the account menu: menu shown', 5, {
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('app-bar-account').click(), {
        appear: '[data-testid="account-identity"]'
      }),
    reset: async ({ page }) => {
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    }
  }),
  accountScenario('Open the add-account dialog: dialog shown', 4, {
    async prepare({ page }) {
      await openMenu(page)
      await page.getByTestId('add-account').click()
      await page.getByTestId('add-account-server').waitFor({ timeout: 15_000 })
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    },
    async run({ page, measure }) {
      await openMenu(page)
      return measure(() => page.getByTestId('add-account').click(), {
        appear: '[data-testid="add-account-server"]'
      })
    },
    reset: async ({ page }) => {
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    }
  }),
  accountScenario(
    `Add the account ${SECOND} (password): its room list shown`,
    3,
    {
      async run({ page, measure }) {
        await fillAddAccount(page)
        return measure(
          () => page.getByTestId('add-account-sign-in').click(),
          { appear: '[data-testid="room-row"]' },
          { timeout: 60_000 }
        )
      },
      reset: ({ page }) => removeExtraAccounts(page)
    }
  ),
  accountScenario(
    'Switch between two accounts: room list of the other shown',
    4,
    {
      async prepare({ page }) {
        await fillAddAccount(page)
        await page.getByTestId('add-account-sign-in').click()
        await page.getByTestId('room-row').first().waitFor({ timeout: 60_000 })
        await page.waitForTimeout(3000)
      },
      async run({ page, measure }, i) {
        // The new account is on screen: the first run goes back to perf, the next to it again
        await openMenu(page)
        await page
          .getByTestId('account-switch')
          .nth(0)
          .waitFor({ timeout: 15_000 })
        const target = page
          .getByTestId('account-switch')
          .filter({ hasText: i % 2 === 0 ? 'perf' : SECOND })
        return measure(
          () => target.click(),
          { appear: '[data-testid="room-row"]' },
          { timeout: 30_000 }
        )
      },
      reset: ({ page }) => page.waitForTimeout(1500)
    }
  ),

  // Encryption screens
  {
    group: 'Encryption',
    name: 'Open Settings › Security: recovery key row shown (masked)',
    async prepare({ page }) {
      await page.goto(`${APP}/settings/about`)
      await page.getByTestId('settings-about').waitFor({ timeout: 30_000 })
      await page.getByTestId('open-security').click()
      await page.getByTestId('recovery-key').waitFor({ timeout: 30_000 })
      await page.getByTestId('open-about').click()
      await page.getByTestId('settings-about').waitFor({ timeout: 15_000 })
    },
    run: ({ page, measure }) =>
      measure(
        () => page.getByTestId('open-security').click(),
        { text: '[data-testid="recovery-key"]', has: '•' },
        { timeout: 30_000 }
      ),
    async reset({ page }) {
      await page.getByTestId('open-about').click()
      await page.getByTestId('settings-about').waitFor({ timeout: 15_000 })
    }
  },
  {
    group: 'Encryption',
    name: 'Verify this device (banner, then device or recovery key)',
    skip: 'the banner shows only on a device that cannot unlock through ToM (a stranded account); the bench device unlocks, so no banner appears',
    run: () => ({})
  },
  {
    group: 'Encryption',
    name: 'Verify a person (profile › Verify, emojis)',
    skip: 'the verify action shows only for a person with a cross-signing identity and needs their device to answer; the load accounts have none',
    run: () => ({})
  },

  // What the stack cannot run
  ...[
    [
      'Platform bar (apps, Twake sign-in)',
      'needs the Twake SSO and TWAKE_DRIVE_URL, which the bench container does not set'
    ],
    ['GIF picker and search', 'no GIF proxy (TWAKE_PROXY_URL) in the stack'],
    ['Drive picker and Drive files', 'no Twake Drive in the stack'],
    ['Mail composer', 'no Twake Mail in the stack'],
    [
      'Calendar (schedule a meeting, intent)',
      'no Twake Calendar and no cozy-stack in the stack'
    ],
    [
      'Assistant (My assistant, suggestions, questions)',
      'no assistant harness behind the side service in the stack'
    ],
    ['Scribe (translate, rewrite)', 'no Scribe in the stack']
  ].map(([name, reason]) => ({
    group: 'Twake platform',
    name,
    skip: reason,
    run: () => ({})
  }))
]
