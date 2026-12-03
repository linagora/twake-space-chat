import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryBotProvisioning } from '@/test/fakes/InMemoryBotProvisioning'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

import { createChatApp } from './createChatApp'

/*
 * Need of 2026-12-03 (docs/assistant-analytics-plan.md, gap 3): `assistant_opened`
 * counts the times the user opens the room of the assistant, no more. Asking it
 * about a message, or activating it, open the room on the way: they are counted
 * as `message_asked_assistant` and `assistant_activated`, not as an opening too.
 */
const BOT = {
  userId: '@bot_alice:localhost',
  deviceId: 'BOTDEVICE',
  masterKey: 'master-key-of-the-bot'
}
const MESSAGE = { senderId: '@bob:localhost', senderName: 'Bob', text: 'Hi' }

function setup(
  bot: ConstructorParameters<typeof InMemoryBotProvisioning>[0] = BOT,
  created: typeof BOT | null = null
): {
  app: ReturnType<typeof createChatApp>
  analytics: InMemoryAnalytics
  encryption: InMemoryEncryption
  chatRepository: InMemoryChatRepository
} {
  const chatRepository = new InMemoryChatRepository({})
  const analytics = new InMemoryAnalytics()
  const encryption = new InMemoryEncryption({ validKey: 'k' })
  encryption.masterKeys.set(BOT.userId, BOT.masterKey)
  const app = createChatApp({
    ...chatPorts(chatRepository),
    roomManagement: new InMemoryRoomManagement(),
    encryption,
    verification: encryption,
    analytics,
    botProvisioning: new InMemoryBotProvisioning(bot, created)
  })
  return { app, analytics, encryption, chatRepository }
}

const names = (analytics: InMemoryAnalytics): string[] =>
  analytics.events.map(event => event.name)

type App = ReturnType<typeof createChatApp>
type Assistant = App['assistant']
type PresentAssistant = {
  [
    K in 'openMyAssistant' | 'askAssistant' | 'activateMyAssistant'
  ]: NonNullable<Assistant[K]>
}

const assistant = (app: App): PresentAssistant => {
  const { openMyAssistant, askAssistant, activateMyAssistant } = app.assistant
  if (!openMyAssistant || !askAssistant || !activateMyAssistant) {
    throw new Error('the app has no assistant')
  }
  return { openMyAssistant, askAssistant, activateMyAssistant }
}

describe('the events of the assistant, as the app wires them', () => {
  it('counts the opening of the room of the assistant by its user', async () => {
    const { app, analytics } = setup()

    const result = await assistant(app).openMyAssistant('pointer')

    expect(result.ok).toBe(true)
    expect(names(analytics)).toEqual(['assistant_opened'])
  })

  it('counts asking about a message as a request, not as an opening', async () => {
    const { app, analytics, encryption, chatRepository } = setup()

    const result = await assistant(app).askAssistant(
      '!r:localhost',
      MESSAGE,
      'pointer'
    )

    expect(result).toEqual({ ok: true, roomId: `!dm-${BOT.userId}` })
    // Behaviour unchanged: the room is opened, the bot trusted, the quote sent
    expect(encryption.trustedDevices).toEqual([
      { userId: BOT.userId, deviceId: BOT.deviceId }
    ])
    expect(chatRepository.sentMessages).toHaveLength(1)
    expect(names(analytics)).toContain('message_asked_assistant')
    expect(names(analytics)).not.toContain('assistant_opened')
    expect(names(analytics)).not.toContain('assistant_open_failed')
  })

  it('counts a failed request as a failed request, not as a failed opening', async () => {
    const { app, analytics } = setup(null)

    const result = await assistant(app).askAssistant(
      '!r:localhost',
      MESSAGE,
      'pointer'
    )

    expect(result).toEqual({ ok: false, error: 'no_assistant' })
    expect(names(analytics)).toContain('message_ask_assistant_failed')
    expect(names(analytics)).not.toContain('assistant_open_failed')
    expect(names(analytics)).not.toContain('assistant_opened')
  })

  it('counts activating as an activation, not as an opening', async () => {
    const { app, analytics, encryption } = setup('not_activated', BOT)

    const result = await assistant(app).activateMyAssistant('pointer')

    expect(result).toEqual({ ok: true, roomId: `!dm-${BOT.userId}` })
    expect(encryption.trustedDevices).toEqual([
      { userId: BOT.userId, deviceId: BOT.deviceId }
    ])
    expect(names(analytics)).toContain('assistant_activated')
    expect(names(analytics)).not.toContain('assistant_opened')
  })

  it('counts a failed activation as such, not as a failed opening', async () => {
    const { app, analytics } = setup('not_activated')

    const result = await assistant(app).activateMyAssistant('pointer')

    expect(result).toEqual({ ok: false, error: 'no_assistant' })
    expect(names(analytics)).toContain('assistant_activate_failed')
    expect(names(analytics)).not.toContain('assistant_open_failed')
    expect(names(analytics)).not.toContain('assistant_opened')
  })

  it('counts an activation whose room could not open as a failed activation only', async () => {
    const { app, analytics, encryption } = setup('not_activated', BOT)
    // The bot publishes another identity than the harness gives
    encryption.masterKeys.set(BOT.userId, 'another-key')

    const result = await assistant(app).activateMyAssistant('pointer')

    expect(result.ok).toBe(false)
    expect(names(analytics)).toContain('assistant_activate_failed')
    expect(names(analytics)).not.toContain('assistant_open_failed')
    expect(names(analytics)).not.toContain('assistant_opened')
  })
})
