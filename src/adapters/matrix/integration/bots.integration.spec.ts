// Runs against the stack of e2e/docker with a bot: `e2e/scripts/start.sh`
// with OPENROUTER_API_KEY (in e2e/.env). Without the bot, skips itself.
import { Method } from 'matrix-js-sdk'

import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { makeOpenMyAssistant } from '@/application/useCases/assistant'
import { InMemoryBotProvisioning } from '@/test/fakes/InMemoryBotProvisioning'

import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

const BOT = '@hermes_demo:localhost'
const RUN = String(Date.now())

async function botIsThere(): Promise<boolean> {
  const response = await fetch(
    `http://127.0.0.1:8008/_matrix/client/v3/profile/${encodeURIComponent(BOT)}`
  )
  return response.ok
}

/**
 * The round trip of a bot (DECISION.md D27): invited by a user, the demo bot joins,
 * announces its commands (through e2e/scripts/hermes-commands.mjs), the
 * composer offers them, and « !help » gets an answer from the bot.
 */
describe('the demo bot on the real stack', () => {
  let alice: ChatUser
  let roomId: string
  let hasBot = false

  beforeAll(async () => {
    hasBot = await botIsThere()
    if (!hasBot) return
    alice = await startUser(`botuser${RUN}`)
    // A room of the app: a member may announce commands (D17). Not
    // encrypted: the demo bot runs without E2EE for now (D27)
    const bob = await startUser(`botwitness${RUN}`)
    roomId = await makeSharedRoom(alice, bob, false)
    bob.chat.stop()
  }, 120_000)

  afterAll(() => {
    if (hasBot) alice.chat.stop()
  })

  it('joins when invited, announces its commands, and answers « !help »', async () => {
    if (!hasBot) {
      console.warn('No bot on the stack (OPENROUTER_API_KEY unset): skipped')
      return
    }
    const invited = await alice.app.members.inviteMember(roomId, BOT, 'pointer')
    expect(invited).toEqual({ ok: true })

    const member = await waitFor(async () =>
      (await alice.app.members.fetchMembers(roomId)).find(m => m.userId === BOT)
    )
    expect(member.isBot).toBe(true)

    const commands = await waitFor(async () => {
      const found = await alice.app.messages.fetchBotCommands(roomId)
      return found.length > 0 ? found : null
    })
    expect(commands.map(command => command.name)).toContain('help')

    const sent = await alice.app.messages.sendMessage(roomId, '/help', {
      input: 'keyboard',
      commands
    })
    expect(sent).toEqual({ ok: true })
    const answer = await waitFor(async () => {
      const view = await alice.app.messages.fetchChatView(roomId)
      return view?.messages.find(
        message => message.senderId === BOT && message.text.length > 0
      )
    })
    expect(answer.isFromBot).toBe(true)
  }, 180_000)
})

/**
 * The assistant of a user (DECISION.md D27): a bot account with an identity,
 * attested by ToM (here, told to the use case directly). The direct room
 * with it is encrypted, and the bot reads what the user writes.
 */
describe('the assistant of a user on the real stack', () => {
  let owner: ChatUser
  let bot: ChatUser
  let masterKey: string

  beforeAll(async () => {
    owner = await startUser(`assistowner${RUN}`)
    bot = await startUser(`assistbot${RUN}`)
    // The identity of the bot, as ToM makes it on the shared agent
    const setUp = await bot.app.encryption.setUpRecovery('pointer')
    if (!setUp.ok) throw new Error(`bot setup ${setUp.error}`)
    const keys = await bot.chat.client.http.authedRequest<{
      master_keys?: Record<string, { keys?: Record<string, string> }>
    }>(Method.Post, '/keys/query', undefined, {
      device_keys: { [bot.chat.client.getUserId() ?? '']: [] }
    })
    masterKey =
      Object.values(
        keys.master_keys?.[bot.chat.client.getUserId() ?? '']?.keys ?? {}
      )[0] ?? ''
  }, 120_000)

  afterAll(() => {
    owner.chat.stop()
    bot.chat.stop()
  })

  const open = (key: string): ReturnType<typeof makeOpenMyAssistant> =>
    makeOpenMyAssistant({
      botProvisioning: new InMemoryBotProvisioning({
        userId: bot.chat.client.getUserId() ?? '',
        deviceId: bot.chat.client.getDeviceId() ?? '',
        masterKey: key
      }),
      roomManagement: owner.chat.roomManagement,
      encryption: owner.chat.encryption,
      analytics: new InMemoryAnalytics()
    })

  it('opens an encrypted direct room with the bot, which reads the message', async () => {
    const opened = await open(masterKey)('pointer')
    if (!opened.ok) throw new Error(opened.error)
    const roomId = opened.roomId
    // The invitation reaches the bot with its sync
    await waitFor(() =>
      Promise.resolve(
        bot.chat.client.getRoom(roomId)?.getMyMembership() === 'invite'
      )
    )
    await bot.chat.client.joinRoom(roomId)
    await waitFor(() =>
      Promise.resolve(
        owner.chat.client.getRoom(roomId)?.hasEncryptionStateEvent() &&
          bot.chat.client
            .getRoom(roomId)
            ?.getMember(owner.chat.client.getUserId() ?? '')
      )
    )
    const sent = await owner.app.messages.sendMessage(
      roomId,
      'hello assistant',
      {
        input: 'keyboard'
      }
    )
    expect(sent).toEqual({ ok: true })

    const read = await waitFor(async () => {
      const view = await bot.app.messages.fetchChatView(roomId)
      return view?.messages.find(message => message.text === 'hello assistant')
    })
    expect(read.undecryptable).toBe(null)
    // The same room again: nothing new is created
    expect(await open(masterKey)('pointer')).toEqual({ ok: true, roomId })
  }, 120_000)

  it('refuses a bot whose identity is not the one ToM attests', async () => {
    expect(await open('not the key')('pointer')).toEqual({
      ok: false,
      error: 'bot_identity_mismatch'
    })
  })
})
