import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryBotProvisioning } from '@/adapters/memory/InMemoryBotProvisioning'
import { InMemoryEncryption } from '@/adapters/memory/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/adapters/memory/InMemoryRoomManagement'
import { NO_PERMISSIONS } from '@/domain/roomManagement'

import { makeInviteMyAssistant, makeOpenMyAssistant } from './assistant'

const BOT = {
  userId: '@bot_alice:localhost',
  deviceId: 'BOTDEVICE',
  masterKey: 'master-key-of-the-bot'
}

function setup(bot: typeof BOT | null = BOT): {
  analytics: InMemoryAnalytics
  encryption: InMemoryEncryption
  roomManagement: InMemoryRoomManagement
  botProvisioning: InMemoryBotProvisioning
  open: ReturnType<typeof makeOpenMyAssistant>
  invite: ReturnType<typeof makeInviteMyAssistant>
} {
  const analytics = new InMemoryAnalytics()
  const encryption = new InMemoryEncryption({ validKey: 'key' })
  const roomManagement = new InMemoryRoomManagement()
  const botProvisioning = new InMemoryBotProvisioning(bot)
  return {
    analytics,
    encryption,
    roomManagement,
    botProvisioning,
    open: makeOpenMyAssistant({
      botProvisioning,
      roomManagement,
      encryption,
      analytics
    }),
    invite: makeInviteMyAssistant({
      botProvisioning,
      roomManagement,
      analytics
    })
  }
}

describe('my assistant', () => {
  it('opens the direct room with the bot, its device trusted on the word of ToM', async () => {
    const { open, encryption, roomManagement, analytics, botProvisioning } =
      setup()
    encryption.masterKeys.set(BOT.userId, BOT.masterKey)

    const result = await open('pointer')

    expect(result).toEqual({ ok: true, roomId: `!dm-${BOT.userId}` })
    expect(encryption.trustedDevices).toEqual([
      { userId: BOT.userId, deviceId: BOT.deviceId }
    ])
    expect(roomManagement.directWith).toEqual([BOT.userId])
    // Its home channel from the first opening (no /sethome to type)
    expect(botProvisioning.homeRooms).toEqual([`!dm-${BOT.userId}`])
    expect(analytics.events.map(event => event.name)).toEqual([
      'assistant_opened'
    ])
  })

  it('opens the room without waiting for ToM to record it as the home of the bot', async () => {
    const { encryption, roomManagement, analytics } = setup()
    encryption.masterKeys.set(BOT.userId, BOT.masterKey)
    const open = makeOpenMyAssistant({
      // ToM records the home once the bot has joined: here, never
      botProvisioning: {
        fetchMyBot: () => Promise.resolve(BOT),
        saveRecovery: () => Promise.resolve(true),
        saveHomeRoom: () => new Promise<void>(() => undefined)
      },
      roomManagement,
      encryption,
      analytics
    })

    expect(await open('pointer')).toEqual({
      ok: true,
      roomId: `!dm-${BOT.userId}`
    })
  })

  it('refuses a bot whose identity is not the one ToM attests', async () => {
    const { open, encryption, roomManagement, analytics, botProvisioning } =
      setup()
    encryption.masterKeys.set(BOT.userId, 'another-master-key')

    const result = await open('pointer')

    expect(result).toEqual({ ok: false, error: 'bot_identity_mismatch' })
    expect(botProvisioning.homeRooms).toEqual([])
    // The room made to read its keys is left at once
    expect(roomManagement.left).toEqual([`!dm-${BOT.userId}`])
    expect(analytics.events.at(-1)).toEqual({
      name: 'assistant_open_failed',
      errorCode: 'bot_identity_mismatch'
    })
  })

  it('has nothing to open when ToM gives no assistant', async () => {
    const { open } = setup(null)

    expect(await open('pointer')).toEqual({ ok: false, error: 'no_assistant' })
  })

  it('invites the bot to a room the user owns', async () => {
    const { invite, roomManagement } = setup()
    roomManagement.permissions.set('!room', {
      ...NO_PERMISSIONS,
      canInvite: true,
      ownPowerLevel: 100
    })

    expect(await invite('!room', 'pointer')).toEqual({ ok: true })
    expect(roomManagement.invited).toEqual([
      { roomId: '!room', userId: BOT.userId }
    ])
  })

  it('refuses the invitation to a room the user does not own', async () => {
    const { invite, roomManagement, analytics } = setup()
    roomManagement.permissions.set('!room', {
      ...NO_PERMISSIONS,
      canInvite: true,
      ownPowerLevel: 50
    })

    expect(await invite('!room', 'pointer')).toEqual({
      ok: false,
      error: 'forbidden'
    })
    expect(roomManagement.invited).toEqual([])
    expect(analytics.events.at(-1)).toMatchObject({
      name: 'assistant_invite_failed',
      errorCode: 'forbidden'
    })
  })
})
