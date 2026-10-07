import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type BotProvisioning } from '@/application/ports/BotProvisioning'
import { type Encryption } from '@/application/ports/Encryption'
import {
  type RoomManagement,
  type RoomManagementError
} from '@/application/ports/RoomManagement'
import { botOf, type MyBotAnswer } from '@/domain/bot'
import { type Result } from '@/domain/result'
import { type CreateRoomResult } from '@/domain/roomManagement'

/** The power level of the creator of a room: its owner. */
const OWNER_LEVEL = 100

export type FetchMyBot = () => Promise<MyBotAnswer>

/** The assistant of the user, as ToM provisioned it (D27); null without. */
export function makeFetchMyBot(deps: {
  botProvisioning: BotProvisioning
}): FetchMyBot {
  return () => deps.botProvisioning.fetchMyBot()
}

export type RecoverMyAssistant = () => Promise<boolean>

/**
 * Asks ToM for the identity of the assistant back, after the agent lost it
 * (`recovery_needed`): the assistant comes back on a new device, with the
 * identity the user already trusts.
 */
export function makeRecoverMyAssistant(deps: {
  botProvisioning: BotProvisioning
  analytics: Analytics
}): RecoverMyAssistant {
  return async () => {
    deps.analytics.track({ name: 'assistant_recovery_asked' })
    const asked = await deps.botProvisioning.saveRecovery()
    if (!asked) deps.analytics.track({ name: 'assistant_recovery_failed' })
    return asked
  }
}

export type FetchMyAssistantRoomId = () => Promise<string | null>

/**
 * The direct room with the assistant of the user, once it exists: the room
 * list keeps it at the top. Null without an assistant or before its room.
 */
export function makeFetchMyAssistantRoomId(deps: {
  botProvisioning: BotProvisioning
  roomManagement: RoomManagement
}): FetchMyAssistantRoomId {
  return async () => {
    const bot = botOf(await deps.botProvisioning.fetchMyBot())
    return bot ? deps.roomManagement.fetchDirectRoomId(bot.userId) : null
  }
}

/**
 * - `no_assistant`: ToM gave none.
 * - `bot_identity_mismatch`: the bot publishes another identity than the
 *   one ToM attests: nothing is opened with it.
 */
export type OpenMyAssistantError =
  'no_assistant' | 'bot_identity_mismatch' | RoomManagementError

export type OpenMyAssistant = (
  input: InputMethod
) => Promise<CreateRoomResult<OpenMyAssistantError>>

/**
 * The encrypted direct room with the assistant of the user: the existing
 * one, or a new one. The device of the bot is marked verified on the word
 * of ToM first (« verified by Twake », D27).
 */
export function makeOpenMyAssistant(deps: {
  botProvisioning: BotProvisioning
  roomManagement: RoomManagement
  encryption: Encryption
  analytics: Analytics
}): OpenMyAssistant {
  const { botProvisioning, roomManagement, encryption, analytics } = deps
  return async input => {
    analytics.track({ name: 'assistant_opened', input })
    const result = await open()
    if (!result.ok) {
      analytics.track({
        name: 'assistant_open_failed',
        errorCode: result.error
      })
    }
    return result
  }

  async function open(): Promise<CreateRoomResult<OpenMyAssistantError>> {
    const bot = botOf(await botProvisioning.fetchMyBot())
    if (!bot) return { ok: false, error: 'no_assistant' }
    // The room first: the keys of the bot are only tracked once it is a
    // member. A bot that is not who ToM says is left at once
    const room = await roomManagement.saveDirectRoom(bot.userId)
    if (!room.ok) return room
    const trusted = await encryption.saveTrustedDevice(
      bot.userId,
      bot.deviceId,
      bot.masterKey
    )
    if (trusted.ok) {
      // Its home channel from the first opening: where it delivers what it
      // does on its own, instead of asking the user to type /sethome. Not
      // waited for: ToM records it only once the bot has joined the room
      void botProvisioning.saveHomeRoom(room.roomId)
      return room
    }
    if (trusted.error === 'identity_mismatch') {
      await roomManagement.saveLeave(room.roomId)
      return { ok: false, error: 'bot_identity_mismatch' }
    }
    return { ok: false, error: 'request_failed' }
  }
}

export type WatchMyAssistantKeys = (
  botUserId: string,
  /** Called after each pass: what ToM gives may have changed. */
  onChange: () => void
) => () => void

/**
 * Trusts the assistant again when its keys change (a new device, a new
 * identity): ToM is asked again, and only the device and the identity it
 * attests are trusted (D27). One pass at a time; changes during a pass make
 * one more. Returns the unsubscribe function.
 */
export function makeWatchMyAssistantKeys(deps: {
  botProvisioning: BotProvisioning
  encryption: Encryption
}): WatchMyAssistantKeys {
  const { botProvisioning, encryption } = deps

  async function trustAgain(): Promise<void> {
    botProvisioning.forgetMyBot()
    const bot = botOf(await botProvisioning.fetchMyBot())
    // ToM may still give the former device (or none): the next change of the
    // keys tries again
    if (!bot) return
    const trusted = await encryption.saveTrustedDevice(
      bot.userId,
      bot.deviceId,
      bot.masterKey
    )
    // The identity the bot publishes is the one ToM attests: its change is
    // approved on the same word. Never on a mismatch, which stays shown
    if (
      trusted.ok &&
      (await encryption.fetchIdentityNeedsApproval(bot.userId))
    ) {
      await encryption.saveIdentityApproval(bot.userId)
    }
  }

  return (botUserId, onChange) => {
    // ponytail: one watch per tab, so N tabs ask ToM N times at each change;
    // move it to the shared worker if that ever shows
    let isRunning = false
    let isAgain = false
    const run = async (): Promise<void> => {
      isAgain = true
      if (isRunning) return
      isRunning = true
      try {
        while (isAgain) {
          isAgain = false
          await trustAgain().catch(() => undefined)
          onChange()
        }
      } finally {
        isRunning = false
      }
    }
    return encryption.subscribeIdentityChange(botUserId, () => {
      void run()
    })
  }
}

export type InviteMyAssistantError = 'no_assistant' | RoomManagementError

export type InviteMyAssistant = (
  roomId: string,
  input: InputMethod
) => Promise<Result<InviteMyAssistantError>>

/**
 * Invites the assistant of the user to a room they own (D27): the creator
 * of the room, who may invite. `forbidden` otherwise.
 */
export function makeInviteMyAssistant(deps: {
  botProvisioning: BotProvisioning
  roomManagement: RoomManagement
  analytics: Analytics
}): InviteMyAssistant {
  const { botProvisioning, roomManagement, analytics } = deps
  return async (roomId, input) => {
    analytics.track({ name: 'assistant_invited', roomId, input })
    const result = await invite(roomId)
    if (!result.ok) {
      analytics.track({
        name: 'assistant_invite_failed',
        roomId,
        errorCode: result.error
      })
    }
    return result
  }

  async function invite(
    roomId: string
  ): Promise<Result<InviteMyAssistantError>> {
    const bot = botOf(await botProvisioning.fetchMyBot())
    if (!bot) return { ok: false, error: 'no_assistant' }
    if (!(await canInviteAssistant(roomManagement, roomId))) {
      return { ok: false, error: 'forbidden' }
    }
    return roomManagement.saveMemberInvite(roomId, bot.userId)
  }
}

/** Whether the user owns the room: its creator, who may invite. */
export async function canInviteAssistant(
  roomManagement: RoomManagement,
  roomId: string
): Promise<boolean> {
  const permissions = await roomManagement.fetchPermissions(roomId)
  return permissions.canInvite && permissions.ownPowerLevel >= OWNER_LEVEL
}
