// Runs against the stack of e2e/docker with a bot: `e2e/scripts/start.sh`
// with OPENROUTER_API_KEY (in e2e/.env). Without the bot, skips itself.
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
 * The round trip of a bot (DECISION.md D27): invited by a user, Hermes joins,
 * announces its commands (through e2e/scripts/hermes-commands.mjs), the
 * composer offers them, and « !help » gets an answer from the bot.
 */
describe('a Hermes bot on the real stack', () => {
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
    const invited = await alice.app.inviteMember(roomId, BOT, 'pointer')
    expect(invited).toEqual({ ok: true })

    const member = await waitFor(async () =>
      (await alice.app.fetchRoomMembers(roomId)).find(m => m.userId === BOT)
    )
    expect(member.isBot).toBe(true)

    const commands = await waitFor(async () => {
      const found = await alice.app.fetchBotCommands(roomId)
      return found.length > 0 ? found : null
    })
    expect(commands.map(command => command.name)).toContain('help')

    const sent = await alice.app.sendMessage(
      roomId,
      '/help',
      'keyboard',
      null,
      [],
      commands
    )
    expect(sent).toEqual({ ok: true })
    const answer = await waitFor(async () => {
      const view = await alice.app.fetchChatView(roomId)
      return view?.messages.find(
        message => message.senderId === BOT && message.text.length > 0
      )
    })
    expect(answer.isFromBot).toBe(true)
  }, 180_000)
})
