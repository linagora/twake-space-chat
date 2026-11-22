// The info pane of a room, its tabs, its edit view, the members, the invite
// dialog and the « … » menu of the header. Reads « Load room N » (100 members,
// owned by someone else) and « Perf media »; every setting is written in
// « Perf write C », where `perf` is the owner. A dialog is opened then
// cancelled, never confirmed.
const GROUP = 'Room info'
const WRITE = 'Perf write C'
const MEDIA = 'Perf media'
const MEMBERS_ROOM = 'Load room 1'

const isPanelOpen = page =>
  page
    .getByTestId('info-panel')
    .count()
    .then(count => count > 0)

/** The room open, its info pane open and quiet (unmeasured). */
async function inInfo(ctx, room) {
  await ctx.openRoom(room)
  if (!(await isPanelOpen(ctx.page)))
    await ctx.page.getByTestId('pane-title-button').click({ timeout: 30_000 })
  await ctx.page.getByTestId('info-panel').waitFor()
  await ctx.page
    .waitForSelector('[data-testid="info-loading"]', {
      state: 'detached',
      timeout: 15_000
    })
    .catch(() => {})
  await ctx.settle()
}

/** A scenario that starts with the info of `room` open. */
const onInfo = (room, scenario) => ({
  group: GROUP,
  async prepare(ctx) {
    await inInfo(ctx, room)
    await scenario.warm?.(ctx)
  },
  ...scenario
})

/** A click of the pane, measured until `appear` is drawn. */
const clickThen =
  (testId, appear, from = ctx => ctx.page) =>
  ctx =>
    ctx.measure(() => from(ctx).getByTestId(testId).click(), { appear })

/** Pages the history back to its start: the files and links of the room are what the device has read. */
async function readHistory(ctx) {
  const older = ctx.page.getByRole('button', { name: 'Load earlier messages' })
  for (let i = 0; i < 8 && (await older.count()); i += 1) {
    await older.click()
    await ctx.settle(300)
  }
}

const tab = (name, appear, extra = {}) =>
  onInfo(extra.room ?? MEDIA, {
    name: `Info tab ${name}${extra.suffix ?? ''}`,
    // The tab shown first is left, so that the click is a change
    warm: async ctx => {
      if (extra.readFirst) await readHistory(ctx)
      await ctx.page.getByTestId(`info-tab-${name.toLowerCase()}`).click()
      await ctx.page.waitForSelector(appear)
      await ctx.page.getByTestId(extra.other ?? 'info-tab-links').click()
      await ctx.settle(300)
    },
    run: ctx =>
      ctx.measure(
        () => ctx.page.getByTestId(`info-tab-${name.toLowerCase()}`).click(),
        extra.done ?? { appear }
      ),
    reset: ctx => ctx.page.getByTestId(extra.other ?? 'info-tab-links').click()
  })

const menuItem = (testId, dialog, label) => ({
  group: GROUP,
  name: `Header « … » menu: ${label} (opens the dialog, then cancel)`,
  async prepare(ctx) {
    await ctx.openRoom(WRITE)
  },
  run: async ctx => {
    await ctx.page.getByTestId('header-more').click()
    await ctx.page.getByTestId(testId).waitFor()
    return ctx.measure(() => ctx.page.getByTestId(testId).click(), {
      appear: `[data-testid="${dialog}"]`
    })
  },
  async reset(ctx) {
    await ctx.page.keyboard.press('Escape')
    await ctx.page.waitForSelector(`[data-testid="${dialog}"]`, {
      state: 'detached',
      timeout: 10_000
    })
  }
})

export const scenarios = [
  // Open the pane
  {
    group: GROUP,
    name: 'Open the room info (a room whose info was never opened)',
    runs: 5,
    async prepare(ctx) {
      // The pane of the first room pays for its code: not what a second room pays
      await inInfo(ctx, 'Load room 10')
      await ctx.page.getByTestId('pane-title-button').click()
    },
    async run(ctx, i) {
      await ctx.openRoom(`Load room ${i + 2}`)
      return ctx.measure(
        () => ctx.page.getByTestId('pane-title-button').click(),
        {
          appear: '[data-testid="info-panel"]'
        }
      )
    },
    reset: ctx => ctx.page.getByTestId('pane-title-button').click()
  },
  {
    group: GROUP,
    name: 'Open the room info (warm, the room opened before)',
    async prepare(ctx) {
      await inInfo(ctx, WRITE)
      await ctx.page.getByTestId('pane-title-button').click()
      await ctx.page.getByTestId('info-panel').waitFor({ state: 'detached' })
      await ctx.settle(300)
    },
    run: ctx =>
      ctx.measure(() => ctx.page.getByTestId('pane-title-button').click(), {
        appear: '[data-testid="info-panel"]'
      }),
    reset: ctx => ctx.page.getByTestId('pane-title-button').click()
  },
  {
    group: GROUP,
    name: 'Close the room info',
    async prepare(ctx) {
      await inInfo(ctx, WRITE)
    },
    run: ctx =>
      ctx.measure(() => ctx.page.getByTestId('pane-title-button').click(), {
        gone: '[data-testid="info-panel"]'
      }),
    async reset(ctx) {
      await ctx.page.getByTestId('pane-title-button').click()
      await ctx.page.getByTestId('info-panel').waitFor()
    }
  },

  // Tabs
  tab('Members', '[data-testid="room-members"]', {
    room: MEMBERS_ROOM,
    suffix: ' (100 members)',
    other: 'info-tab-media'
  }),
  tab('Media', '[data-testid="shared-media"]', {
    suffix: ' (first tile drawn)',
    done: { image: '[data-testid="shared-media"] img' }
  }),
  tab('Links', '[data-testid="shared-links"]', { other: 'info-tab-media' }),
  tab('Files', '[data-testid="shared-files"]', { readFirst: true }),

  // Tiles and notification levels
  onInfo(WRITE, {
    name: 'Info tile « More » (notification levels shown)',
    run: clickThen('info-more', '[role="menu"]'),
    async reset(ctx) {
      await ctx.page.keyboard.press('Escape')
      await ctx.page.waitForSelector('[role="menu"]', { state: 'detached' })
    }
  }),
  onInfo(WRITE, {
    name: 'Choose a notification level of the room (the menu closes, the level is saved)',
    run: async ctx => {
      await ctx.page.getByTestId('info-more').click()
      await ctx.page.getByTestId('level-mentions').waitFor()
      return ctx.measure(() => ctx.page.getByTestId('level-mentions').click(), {
        gone: '[role="menu"]'
      })
    },
    async reset(ctx) {
      // Back to « all » whatever was saved (on this stack the choice shows in
      // no menu and in no push rule 12 s later: see the report)
      const { page } = ctx
      await ctx.settle(500)
      await page.getByTestId('info-more').click()
      await page.getByTestId('level-all').click()
      await page.waitForSelector('[role="menu"]', { state: 'detached' })
    }
  }),
  {
    group: GROUP,
    name: 'Info tile « Video » (starts a call)',
    skip: 'rings the room and joins a call: measured in the calls group, not a pane'
  },

  // Edit view, roles and permissions, share link (the owner of « Perf write C »)
  onInfo(WRITE, {
    name: 'Edit view of the room (Edit)',
    run: clickThen('info-edit', '[data-testid="edit-room"]'),
    reset: ctx => ctx.page.getByTestId('edit-room-back').click()
  }),
  onInfo(WRITE, {
    name: 'Assign roles / Permissions of the room',
    async warm(ctx) {
      await ctx.page.getByTestId('info-edit').click()
      await ctx.page.getByTestId('edit-assign-roles').waitFor()
    },
    run: clickThen('edit-assign-roles', '[data-testid="room-permissions"]'),
    async reset(ctx) {
      await ctx.page.getByTestId('permissions-back').click()
      await ctx.page.getByTestId('edit-assign-roles').waitFor()
    }
  }),
  onInfo(WRITE, {
    name: 'Permissions: « Add » opens the roles dialog',
    async warm(ctx) {
      await ctx.page.getByTestId('info-edit').click()
      await ctx.page.getByTestId('edit-assign-roles').click()
      await ctx.page.getByTestId('permissions-add').waitFor()
    },
    run: clickThen('permissions-add', '[data-testid="assign-roles"]'),
    async reset(ctx) {
      await ctx.page.keyboard.press('Escape')
      await ctx.page.waitForSelector('[data-testid="assign-roles"]', {
        state: 'detached'
      })
    }
  }),
  onInfo(WRITE, {
    name: 'Copy the share link of the room (copy confirmed)',
    run: ctx =>
      ctx.measure(() => ctx.page.getByTestId('link-copy-button').click(), {
        text: '[role="status"]',
        has: 'opied'
      }),
    reset: ctx => ctx.settle(2500)
  }),
  {
    group: GROUP,
    name: 'Ownership dialog of the room',
    skip: 'only for the creator of a room v12 whose ownership can move; the seed rooms are older'
  },

  // Members and profile
  onInfo(MEMBERS_ROOM, {
    name: 'Open the profile of a member (from the members list)',
    async warm(ctx) {
      await ctx.page.getByTestId('info-tab-members').click()
      await ctx.page.getByTestId('room-members').waitFor()
    },
    run: ctx =>
      ctx.measure(() => ctx.page.getByTestId('member-open').nth(2).click(), {
        appear: '[data-testid="profile-panel"]'
      }),
    async reset(ctx) {
      await ctx.page
        .getByTestId('profile-panel')
        .getByRole('button', { name: 'Close' })
        .click()
      await ctx.page.getByTestId('room-members').waitFor()
    }
  }),
  {
    group: GROUP,
    name: 'Open the profile of a person (click on a message author)',
    async prepare(ctx) {
      await ctx.openRoom(MEDIA)
    },
    run: ctx =>
      ctx.measure(
        () => ctx.page.getByTestId('message-author').first().click(),
        {
          appear: '[data-testid="profile-panel"]'
        }
      ),
    async reset(ctx) {
      await ctx.page
        .getByTestId('profile-panel')
        .getByRole('button', { name: 'Close' })
        .click()
      await ctx.page.getByTestId('profile-panel').waitFor({ state: 'detached' })
    }
  },

  // Invite a member
  onInfo(WRITE, {
    name: 'Invite a member: the dialog opens',
    async warm(ctx) {
      await ctx.page.getByTestId('info-tab-members').click()
      await ctx.page.getByTestId('invite-member').waitFor()
    },
    run: clickThen('invite-member', '[data-testid="add-members-dialog"]'),
    async reset(ctx) {
      await ctx.page.keyboard.press('Escape')
      await ctx.page.waitForSelector('[data-testid="add-members-dialog"]', {
        state: 'detached'
      })
    }
  }),
  onInfo(WRITE, {
    name: 'Invite a member: first letter typed, people of the directory listed',
    async warm(ctx) {
      await ctx.page.getByTestId('info-tab-members').click()
      await ctx.page.getByTestId('invite-member').click()
      await ctx.page.getByPlaceholder('Search contacts').waitFor()
    },
    run: async ctx => {
      const search = ctx.page.getByPlaceholder('Search contacts')
      await search.click()
      return ctx.measure(() => search.press('b'), {
        text: '[data-testid="add-member-option"]',
        has: '@bob:localhost'
      })
    },
    reset: ctx => ctx.page.getByPlaceholder('Search contacts').fill('')
  }),

  // Header « … » menu
  {
    group: GROUP,
    name: 'Header « … » menu opens',
    async prepare(ctx) {
      await ctx.openRoom(WRITE)
    },
    run: ctx =>
      ctx.measure(() => ctx.page.getByTestId('header-more').click(), {
        appear: '[role="menu"]'
      }),
    async reset(ctx) {
      await ctx.page.keyboard.press('Escape')
      await ctx.page.waitForSelector('[role="menu"]', { state: 'detached' })
    }
  },
  menuItem('menu-report', 'report-room-dialog', 'Report'),
  menuItem('menu-leave', 'leave-room-confirm', 'Leave room'),
  menuItem('menu-delete-chat', 'delete-chat-confirm', 'Delete chat'),
  {
    group: GROUP,
    name: 'Header « … » menu: Room info',
    async prepare(ctx) {
      await ctx.openRoom(WRITE)
    },
    run: async ctx => {
      await ctx.page.getByTestId('header-more').click()
      await ctx.page.getByTestId('menu-room-info').waitFor()
      return ctx.measure(() => ctx.page.getByTestId('menu-room-info').click(), {
        appear: '[data-testid="info-panel"]'
      })
    },
    reset: ctx => ctx.page.getByTestId('pane-title-button').click()
  }
]
