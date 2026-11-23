// Create, Contacts and Activity pages (inventory section K). The helpers at the
// top are shared with the other scenario files of this agent (12 to 14).
import { APP } from '../lib.mjs'
import { call, login, room, roomsByName } from '../matrix.mjs'

export const WRITE_ROOM = 'Perf write D'

let tokens = {}
/** A Matrix token of a bench account, kept for the whole run. */
export const tokenOf = async user => (tokens[user] ??= await login(user))

/** The id of « Perf write D », read with load000 (a few rooms, not 300). */
let writeRoom
export async function writeRoomId() {
  writeRoom ??= (await roomsByName(await tokenOf('load000'))).get(WRITE_ROOM)
  if (!writeRoom) throw new Error(`${WRITE_ROOM} is not in the seed`)
  return writeRoom
}

/** `perf` leaves and forgets a room made by a scenario. */
export async function leaveAndForget(roomId) {
  const perf = await tokenOf('perf')
  await call('POST', `/_matrix/client/v3/rooms/${room(roomId)}/leave`, perf, {})
  await call(
    'POST',
    `/_matrix/client/v3/rooms/${room(roomId)}/forget`,
    perf,
    {}
  )
}

/** The room id in the address of the page (/rooms/<id>). */
export const roomIdOf = page =>
  decodeURIComponent(new URL(page.url()).pathname.split('/')[2] ?? '')

/** perf gets people in its address book at ToM (the stack has none): additive, once. */
let hasContacts = false
export async function ensureContacts() {
  if (hasContacts) return
  const contacts = [
    'alice',
    'bob',
    'dana',
    'erin',
    ...Array.from({ length: 8 }, (_, i) => `load00${i}`)
  ].map(user => ({
    mxid: `@${user}:localhost`,
    display_name: user
  }))
  await fetch('http://127.0.0.1:3001/_twake/addressbook', {
    method: 'POST',
    headers: {
      authorization: `Bearer ${await tokenOf('perf')}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ contacts })
  })
  hasContacts = true
}

const hub = async page => {
  await page.getByTestId('create-room').click()
  await page.getByTestId('create-hub').waitFor({ timeout: 15_000 })
}

/** Back to the screen before: the browser history is the app's own. */
const back = async page => {
  await page.goBack()
  await page.waitForTimeout(300)
}

// « direct » and « voice » have no tile in the hub: a contact of the list makes the direct room
const KINDS = [
  // kind, what shows when its form is there
  ['group', '[data-testid="create-group-people"]'],
  ['feed', '[data-testid="create-room-view"]'],
  ['space', '[data-testid="create-room-view"]'],
  ['page', '[data-testid="create-room-view"]']
]

/** To the second step of a new group: the name field. */
async function toNameStep(page) {
  await page.goto(`${APP}/new/group`)
  await page.getByTestId('create-group-people').waitFor({ timeout: 30_000 })
  await page.getByTestId('create-group-next').click()
  await page.getByTestId('create-name').waitFor({ timeout: 15_000 })
}

export const scenarios = [
  {
    group: 'Create',
    name: 'Open the Create page (pen of the room list): page shown',
    async prepare({ page }) {
      await hub(page)
      await back(page)
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('create-room').click(), {
        appear: '[data-testid="create-hub"]'
      }),
    reset: ({ page }) => back(page)
  },
  {
    group: 'Create',
    name: 'Open the Create page: first contact of its list shown',
    async prepare({ page }) {
      await ensureContacts()
      await hub(page)
      await page
        .getByTestId('create-contact')
        .first()
        .waitFor({ timeout: 30_000 })
        .catch(() => {})
      await back(page)
    },
    run: ({ page, measure }) =>
      measure(
        () => page.getByTestId('create-room').click(),
        { appear: '[data-testid="create-contact"]' },
        { timeout: 20_000 }
      ),
    reset: ({ page }) => back(page)
  },
  ...KINDS.map(([kind, shown]) => ({
    group: 'Create',
    name: `Open the « ${kind} » form of the Create page: form shown`,
    async prepare({ page }) {
      await hub(page)
      await page.getByTestId(`create-${kind}`).click()
      await page.waitForSelector(shown, { timeout: 15_000 })
      await back(page)
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId(`create-${kind}`).click(), {
        appear: shown
      }),
    reset: ({ page }) => back(page)
  })),
  {
    group: 'Create',
    name: 'Open the « direct » and « voice » forms of the Create page',
    skip: 'no tile in the hub: a direct room is made by picking a contact (measured as the contacts of the Create page), a voice room from the group form',
    run: () => ({})
  },
  {
    group: 'Create',
    name: 'New group, step 2: « Next » shows the name and details form',
    async prepare({ page }) {
      await hub(page)
      await page.getByTestId('create-group').click()
      await page.getByTestId('create-group-people').waitFor({ timeout: 15_000 })
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('create-group-next').click(), {
        appear: '[data-testid="create-name"]'
      }),
    async reset({ page }) {
      await page.goto(`${APP}/new/group`)
      await page.getByTestId('create-group-people').waitFor({ timeout: 15_000 })
    }
  },
  {
    group: 'Create',
    name: 'Create a group « Bench tmp »: empty conversation shown',
    runs: 4,
    async prepare({ page }) {
      await toNameStep(page)
    },
    async run({ page, measure }, i) {
      await page.getByTestId('create-name').fill(`Bench tmp ${Date.now()}x${i}`)
      return measure(
        () => page.getByTestId('create-submit').click(),
        {
          appear: '[data-testid="empty-conversation"]'
        },
        { timeout: 30_000 }
      )
    },
    async reset({ page }) {
      // The room made leaves the account, so that nothing stays in the list
      const id = roomIdOf(page)
      if (id.startsWith('!')) await leaveAndForget(id)
      await toNameStep(page)
    }
  },
  {
    group: 'Create',
    name: 'Open « New folder » (Settings › Folders): folder page shown',
    async prepare({ page }) {
      await page.goto(`${APP}/settings/folders`)
      await page.getByTestId('folder-new').waitFor({ timeout: 30_000 })
      await page.getByTestId('folder-new').click()
      await page.getByTestId('folder-page').waitFor({ timeout: 15_000 })
      await back(page)
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('folder-new').click(), {
        appear: '[data-testid="folder-page"]'
      }),
    reset: ({ page }) => back(page)
  },

  // Contacts
  {
    group: 'Contacts',
    name: 'Open the Contacts page (bottom bar): page shown',
    async prepare({ page }) {
      await page.getByTestId('nav-contacts').click()
      await page.getByTestId('contacts').waitFor({ timeout: 15_000 })
      await page.getByTestId('nav-chat').click()
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('nav-contacts').click(), {
        text: '[data-testid="contacts"]',
        has: ''
      }),
    reset: ({ page }) => page.getByTestId('nav-chat').click()
  },
  {
    group: 'Contacts',
    name: 'Open the Contacts page: first contact row shown',
    async prepare({ page }) {
      await ensureContacts()
      await page.getByTestId('nav-contacts').click()
      await page.getByTestId('contact').first().waitFor({ timeout: 30_000 })
      await page.getByTestId('nav-chat').click()
    },
    run: ({ page, measure }) =>
      measure(
        () => page.getByTestId('nav-contacts').click(),
        { text: '[data-testid="contact"]', has: '' },
        { timeout: 20_000 }
      ),
    reset: ({ page }) => page.getByTestId('nav-chat').click()
  },
  {
    group: 'Contacts',
    name: 'Search a person (keystroke that leaves no match): « No contact matches » shown',
    async prepare({ page }) {
      await ensureContacts()
      await page.getByTestId('nav-contacts').click()
      await page.getByTestId('contact').first().waitFor({ timeout: 30_000 })
    },
    async run({ page, measure }) {
      await page.getByTestId('contacts-search').fill('qzxw')
      await page.getByTestId('contacts-search').focus()
      return measure(
        () => page.keyboard.press('v'),
        { text: '[data-testid="contacts"]', has: 'No contact matches' },
        { timeout: 20_000 }
      )
    },
    async reset({ page }) {
      await page.getByTestId('contacts-search').fill('')
      await page.getByTestId('contact').first().waitFor({ timeout: 15_000 })
    }
  },
  {
    group: 'Contacts',
    name: 'Open the new contact dialog (« + »): dialog shown',
    async prepare({ page }) {
      await page.getByTestId('nav-contacts').click()
      await page.getByTestId('contacts-add').click()
      await page.getByTestId('new-contact-id').waitFor({ timeout: 15_000 })
      await page.keyboard.press('Escape')
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('contacts-add').click(), {
        appear: '[data-testid="new-contact-id"]'
      }),
    async reset({ page }) {
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    }
  },
  {
    group: 'Contacts',
    name: 'Open the invite dialog (share): dialog and link shown',
    async prepare({ page }) {
      await page.getByTestId('nav-contacts').click()
      await page.getByTestId('contacts-share').click()
      await page.getByTestId('invite-dialog').waitFor({ timeout: 15_000 })
      await page.keyboard.press('Escape')
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('contacts-share').click(), {
        appear: '[data-testid="invite-dialog"]'
      }),
    async reset({ page }) {
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
    }
  },

  // Activity
  {
    group: 'Activity',
    name: 'Open the Activity page (bottom bar): page shown',
    async prepare(ctx) {
      // A mention of perf by load000, so that the page holds an item
      const roomId = await writeRoomId()
      await call(
        'PUT',
        `/_matrix/client/v3/rooms/${room(roomId)}/send/m.room.message/act${Date.now()}`,
        await tokenOf('load000'),
        {
          msgtype: 'm.text',
          body: 'perf please look at this',
          'm.mentions': { user_ids: ['@perf:localhost'] }
        }
      )
      await ctx.page.getByTestId('nav-activity').click()
      await ctx.page.getByTestId('activity').waitFor({ timeout: 15_000 })
      await ctx.page.getByTestId('nav-chat').click()
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('nav-activity').click(), {
        text: '[data-testid="activity"]',
        has: ''
      }),
    reset: ({ page }) => page.getByTestId('nav-chat').click()
  },
  ...['unread', 'mentions', 'replies', 'saved', 'all'].map(filter => ({
    group: 'Activity',
    name: `Activity filter « ${filter} »: chip pressed and list redrawn`,
    async prepare({ page }) {
      await page.goto(`${APP}/activity`)
      await page.getByTestId('activity-filter-all').waitFor({ timeout: 30_000 })
      await page.waitForTimeout(500)
      // « all » is the chip pressed on arrival: measure it from another one
      if (filter === 'all') {
        await page.getByTestId('activity-filter-unread').click()
        await page.waitForSelector(
          '[data-testid="activity-filter-unread"][aria-pressed="true"]'
        )
        await page.waitForTimeout(300)
      }
    },
    run: ({ page, measure }) =>
      measure(() => page.getByTestId(`activity-filter-${filter}`).click(), {
        appear: `[data-testid="activity-filter-${filter}"][aria-pressed="true"]`
      }),
    async reset({ page }) {
      // Back on « All » (the chip pressed when « all » is measured is the other one)
      await page
        .getByTestId(
          filter === 'all' ? 'activity-filter-unread' : 'activity-filter-all'
        )
        .click()
      await page.waitForTimeout(200)
    }
  })),
  {
    group: 'Activity',
    name: 'Search in the Activity (keystroke that leaves no match): empty state shown',
    async prepare({ page }) {
      await page.goto(`${APP}/activity`)
      await page.getByTestId('activity-search').waitFor({ timeout: 30_000 })
    },
    async run({ page, measure }) {
      await page.getByTestId('activity-search').fill('qzxw')
      await page.getByTestId('activity-search').focus()
      return measure(() => page.keyboard.press('v'), {
        text: '[data-testid="activity-empty"]',
        has: 'No'
      })
    },
    reset: ({ page }) => page.getByTestId('activity-search').fill('')
  },
  {
    group: 'Activity',
    name: 'Open an item of the Activity: room shown',
    async prepare({ page }) {
      await page.goto(`${APP}/activity`)
      await page
        .getByTestId('activity-open')
        .first()
        .waitFor({ timeout: 30_000 })
      await page.getByTestId('activity-open').first().click()
      await page.getByTestId('timeline').waitFor({ timeout: 30_000 })
      await page.goto(`${APP}/activity`)
    },
    run: ({ page, measure }) =>
      measure(
        () => page.getByTestId('activity-open').first().click(),
        { measure: 'twake-chat:room-open' },
        { timeout: 30_000 }
      ),
    async reset({ page }) {
      await page.goto(`${APP}/activity`)
      await page
        .getByTestId('activity-open')
        .first()
        .waitFor({ timeout: 30_000 })
    }
  }
]
