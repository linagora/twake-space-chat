import { InMemoryNotifier } from '@/adapters/memory/InMemoryNotifier'
import { type IncomingNotice } from '@/domain/notifications'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeWatchNotifications } from './notifications'

const NOTICE: IncomingNotice = {
  roomId: '!a',
  roomName: 'Release',
  messageId: '$1',
  senderName: 'Bob',
  text: 'shipping Friday',
  isOwn: false,
  isDirect: true,
  isMention: false
}

const flush = (): Promise<void> => new Promise(resolve => setTimeout(resolve))

const setup = (): {
  chatRepository: InMemoryChatRepository
  notifier: InMemoryNotifier
} => {
  const chatRepository = new InMemoryChatRepository({})
  const notifier = new InMemoryNotifier()
  notifier.preferences = { browser: true, sound: true, showText: true }
  makeWatchNotifications({ ...chatPorts(chatRepository), notifier })({
    isRoomOnScreen: () => false,
    onOpen: () => undefined
  })
  return { chatRepository, notifier }
}

// Issue #1185: a message sent without sound is told, never heard
describe('watchNotifications, a message sent without sound', () => {
  it('plays the sound of a normal message (control)', async () => {
    const { chatRepository, notifier } = setup()

    chatRepository.emitIncoming(NOTICE)
    await flush()

    expect(notifier.sounds).toBe(1)
  })

  it('shows its notification but plays no sound', async () => {
    const { chatRepository, notifier } = setup()
    const show = jest.spyOn(notifier, 'show')

    chatRepository.emitIncoming({ ...NOTICE, isSilent: true })
    await flush()

    expect(show).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Bob', body: 'shipping Friday' })
    )
    expect(notifier.sounds).toBe(0)
  })

  it('asks the system for a notification without its own sound', async () => {
    const { chatRepository, notifier } = setup()
    const show = jest.spyOn(notifier, 'show')

    chatRepository.emitIncoming({ ...NOTICE, isSilent: true })
    await flush()

    expect(show).toHaveBeenCalledWith(expect.objectContaining({ silent: true }))
  })

  it('stays silent when it mentions the user', async () => {
    const { chatRepository, notifier } = setup()

    chatRepository.emitIncoming({ ...NOTICE, isMention: true, isSilent: true })
    await flush()

    expect(notifier.shown).toHaveLength(1)
    expect(notifier.sounds).toBe(0)
  })

  it('leaves a normal notification with the sound of the system', async () => {
    const { chatRepository, notifier } = setup()
    const show = jest.spyOn(notifier, 'show')

    chatRepository.emitIncoming(NOTICE)
    await flush()

    expect(show).toHaveBeenCalledWith(
      expect.not.objectContaining({ silent: true })
    )
  })
})
