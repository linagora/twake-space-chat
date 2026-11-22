// Calls (inventory section M): the pre-call dialog, the call, its controls,
// the call window and an incoming ring. LiveKit and the token service are in
// the stack, the browser has a fake camera and microphone. The call is left
// in `reset` and in the `finally` of a run, even on failure.
import { call, room } from '../matrix.mjs'
import {
  WRITE_ROOM,
  tokenOf,
  writeRoomId
} from './11-create-contacts-activity.mjs'

const STAGE = '[data-testid="call-stage"]'

/** Opens « Perf write D » from the list, then the pre-call dialog. */
async function openPreCall(ctx) {
  await ctx.openRoom(WRITE_ROOM)
  await ctx.page.getByTestId('start-call').click()
  await ctx.page.getByTestId('pre-call-dialog').waitFor({ timeout: 30_000 })
}

/** In the call of the room, own tile shown (the dialog and the call chunk loaded). */
async function joinCall(ctx) {
  await openPreCall(ctx)
  await ctx.page.getByTestId('join-call').click()
  await ctx.page.getByTestId('call-tile').first().waitFor({ timeout: 60_000 })
  await ctx.settle(500)
}

/** Out of any call or dialog of the call, whatever the screen shows. */
async function leaveCall({ page }) {
  for (let i = 0; i < 3; i += 1) {
    const cancel = page.getByTestId('pre-call-cancel')
    if (await cancel.isVisible().catch(() => false))
      await cancel.click().catch(() => {})
    const leave = page.getByTestId('leave-call').first()
    if (await leave.isVisible().catch(() => false)) {
      await leave.click().catch(() => {})
      await page.waitForTimeout(800)
    }
  }
}

/** The call window back in its room (menu « Expand »). */
async function expandWindow({ page }) {
  await page.getByTestId('call-window-menu').click()
  await page.getByTestId('call-window-expand').click()
  await page.getByTestId('call-stage').first().waitFor({ timeout: 15_000 })
  await page.waitForTimeout(500)
}

/** A call scenario: in the call before each run, out of it at the end. */
const inCall = (name, run, { reset, runs = 4, prepare } = {}) => ({
  group: 'Calls',
  name,
  runs,
  async prepare(ctx) {
    await joinCall(ctx)
    await prepare?.(ctx)
  },
  async run(ctx, i) {
    try {
      return await run(ctx, i)
    } catch (error) {
      await leaveCall(ctx)
      throw error
    }
  },
  async reset(ctx, i) {
    await reset?.(ctx, i)
    if (i === runs - 1) await leaveCall(ctx)
  }
})

const MEMBER = 'org.matrix.msc3401.call.member'
const MEMBER_KEY = '_@load000:localhost_BENCHRING_m.call'

/**
 * load000 is in the call of the room (a membership, no media): the ring of a
 * call is read only in a room that has one. `perf` lets anyone write it.
 */
async function otherPersonInCall(inCall) {
  const roomId = await writeRoomId()
  const url = `/_matrix/client/v3/rooms/${room(roomId)}/state/${MEMBER}/${encodeURIComponent(MEMBER_KEY)}`
  {
    const perf = await tokenOf('perf')
    const levels = await call(
      'GET',
      `/_matrix/client/v3/rooms/${room(roomId)}/state/m.room.power_levels`,
      perf
    )
    if (levels.events?.[MEMBER] !== 0)
      await call(
        'PUT',
        `/_matrix/client/v3/rooms/${room(roomId)}/state/m.room.power_levels`,
        perf,
        {
          ...levels,
          events: { ...levels.events, [MEMBER]: 0 }
        }
      )
  }
  await call(
    'PUT',
    url,
    await tokenOf('load000'),
    inCall
      ? {
          application: 'm.call',
          call_id: '',
          scope: 'm.room',
          device_id: 'BENCHRING',
          expires: 600_000,
          created_ts: Date.now(),
          focus_active: {
            type: 'livekit',
            focus_selection: 'oldest_membership'
          },
          foci_preferred: []
        }
      : {}
  )
}

/** Rings the room as load000 does (MSC4075), the way e2e/tests/rooms.ts bobRings does. */
async function ring() {
  await call(
    'PUT',
    `/_matrix/client/v3/rooms/${room(await writeRoomId())}/send/org.matrix.msc4075.rtc.notification/ring${Date.now()}`,
    await tokenOf('load000'),
    {
      notification_type: 'ring',
      sender_ts: Date.now(),
      lifetime: 90_000,
      'm.mentions': { room: true }
    }
  )
}

export const scenarios = [
  {
    group: 'Calls',
    name: 'Open the pre-call dialog (first in the page): dialog shown',
    runs: 5,
    prepare: ctx => ctx.newPageLoad({ room: WRITE_ROOM }),
    run: ({ page, measure }) =>
      measure(() => page.getByTestId('start-call').click(), {
        appear: '[data-testid="pre-call-dialog"]'
      }),
    reset: ctx => ctx.newPageLoad({ room: WRITE_ROOM })
  },
  {
    group: 'Calls',
    name: 'Join the call (first of the page): call stage and own tile shown',
    runs: 5,
    async prepare(ctx) {
      await ctx.newPageLoad()
      await openPreCall(ctx)
    },
    async run(ctx) {
      try {
        return await ctx.measure(
          () => ctx.page.getByTestId('join-call').click(),
          { appear: '[data-testid="call-tile"]' },
          { timeout: 60_000 }
        )
      } catch (error) {
        await leaveCall(ctx)
        throw error
      }
    },
    async reset(ctx) {
      await ctx.settle(500)
      await leaveCall(ctx) // before the reload: no membership left behind
      await ctx.newPageLoad()
      await openPreCall(ctx)
    }
  },
  {
    group: 'Calls',
    name: 'Open the pre-call dialog (first time: lazy chunks): dialog shown',
    runs: 4,
    async prepare(ctx) {
      await ctx.openRoom(WRITE_ROOM)
    },
    async run({ page, measure }) {
      return measure(() => page.getByTestId('start-call').click(), {
        appear: '[data-testid="pre-call-dialog"]'
      })
    },
    async reset({ page }) {
      await page.getByTestId('pre-call-cancel').click()
      await page
        .getByTestId('pre-call-dialog')
        .waitFor({ state: 'detached', timeout: 15_000 })
    }
  },
  {
    group: 'Calls',
    name: 'Join the call (warm): call stage and own tile shown',
    runs: 3,
    async prepare(ctx) {
      await openPreCall(ctx)
    },
    async run(ctx) {
      try {
        return await ctx.measure(
          () => ctx.page.getByTestId('join-call').click(),
          { appear: '[data-testid="call-tile"]' },
          { timeout: 60_000 }
        )
      } catch (error) {
        await leaveCall(ctx)
        throw error
      }
    },
    async reset(ctx) {
      await ctx.settle(500)
      await leaveCall(ctx)
      // The next run begins at the dialog again
      await openPreCall(ctx)
    }
  },
  inCall(
    'Mute and unmute the microphone: button pressed state changes',
    ({ page, measure }) =>
      measure(() => page.getByTestId('call-microphone').click(), {
        appear: '[data-testid="call-microphone"][aria-pressed="false"]'
      }),
    { reset: ({ page }) => page.getByTestId('call-microphone').click() }
  ),
  inCall(
    'Turn the camera on: button pressed state changes',
    ({ page, measure }) =>
      measure(() => page.getByTestId('call-camera').click(), {
        appear: '[data-testid="call-camera"][aria-pressed="true"]'
      }),
    { reset: ({ page }) => page.getByTestId('call-camera').click() }
  ),
  inCall(
    'Open the microphone devices menu: devices listed',
    ({ page, measure }) =>
      measure(() => page.getByTestId('call-microphone-menu').click(), {
        appear: '[data-testid^="call-device-"], [data-testid="call-no-device"]'
      }),
    {
      reset: async ({ page }) => {
        await page.keyboard.press('Escape')
        await page.waitForTimeout(300)
      }
    }
  ),
  inCall(
    'Open the camera devices menu: devices and backgrounds listed',
    ({ page, measure }) =>
      measure(() => page.getByTestId('call-camera-menu').click(), {
        appear:
          '[data-testid^="call-background-"], [data-testid^="call-device-"]'
      }),
    {
      reset: async ({ page }) => {
        await page.keyboard.press('Escape')
        await page.waitForTimeout(300)
      }
    }
  ),
  {
    group: 'Calls',
    name: 'Share the screen',
    skip: 'getDisplayMedia asks the system for a window to share: no prompt can be answered in the headless bench browser',
    run: () => ({})
  },
  inCall(
    'Detach the call to its window: window shown',
    ({ page, measure }) =>
      measure(() => page.getByTestId('call-detach').click(), {
        appear: '[data-testid="call-window"]'
      }),
    { reset: expandWindow }
  ),
  inCall(
    'Leave the room of the call (open another room): call window shown',
    async ({ page, measure, roomRow }) => {
      // In a call the list is folded: unfolded first, unmeasured
      if (
        !(await page
          .getByTestId('room-list')
          .isVisible()
          .catch(() => false))
      )
        await page.getByTestId('fold-list').click()
      const row = await roomRow('Perf media')
      return measure(() => row.click(), {
        appear: '[data-testid="call-window"]'
      })
    },
    { reset: expandWindow }
  ),
  inCall(
    'Leave the call: stage gone',
    ({ page, measure }) =>
      measure(() => page.getByTestId('leave-call').first().click(), {
        gone: STAGE
      }),
    {
      // Back in the call for the next run
      reset: async ctx => {
        await joinCall(ctx)
      }
    }
  ),
  {
    group: 'Calls',
    name: 'Incoming ring from another person (the send by the API is counted): ring banner shown',
    runs: 3,
    async prepare({ page }) {
      await writeRoomId()
      await otherPersonInCall(false)
      await page.waitForTimeout(500)
    },
    async run({ page, measure }) {
      await otherPersonInCall(true)
      await page.waitForTimeout(1500)
      // The ring is not a click: the clock starts as the send does
      return measure(
        ring,
        { appear: '[data-testid="incoming-call"]' },
        { startNow: true, timeout: 30_000 }
      )
    },
    async reset({ page }) {
      await page
        .getByTestId('decline-call')
        .first()
        .click({ timeout: 10_000 })
        .catch(() => {})
      await otherPersonInCall(false)
      await page.waitForTimeout(800)
    }
  },
  {
    group: 'Calls',
    name: 'Record, captions, transcription, raised hand',
    skip: 'recording, captions and transcription need Meet with Egress and a second participant; they do not run headless here',
    run: () => ({})
  }
]
