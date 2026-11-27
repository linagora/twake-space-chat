import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { createChatApp, type ChatApp } from '@/app/createChatApp'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { InMemoryEncryption } from '@/test/fakes/InMemoryEncryption'
import { InMemoryRoomManagement } from '@/test/fakes/InMemoryRoomManagement'
import { chatPorts } from '@/test/fakes/chatPorts'

// A room opens: its history is read back to where the user stopped, so that
// a mention received while away is counted and reached (Clément, 2026-11-27)

const ROOM = '!room:test'

function appOn(repository: InMemoryChatRepository): ChatApp {
  return createChatApp({
    ...chatPorts(repository),
    roomManagement: new InMemoryRoomManagement('@me:test'),
    encryption: new InMemoryEncryption({ validKey: 'k' }),
    verification: new InMemoryEncryption({ validKey: 'k' }),
    analytics: new InMemoryAnalytics()
  })
}

const aRepository = (): InMemoryChatRepository => {
  const repository = new InMemoryChatRepository({
    messages: { [ROOM]: [aMessage({ id: '$latest' })] },
    olderPages: {
      [ROOM]: [
        [aMessage({ id: '$older' })],
        [aMessage({ id: '$read' }), aMessage({ id: '$unread' })],
        [aMessage({ id: '$then' })]
      ]
    }
  })
  repository.readPoints.set(ROOM, '$read')
  return repository
}

describe('loadUnreadHistory', () => {
  it('loads the history of a room back to where the user stopped', async () => {
    const repository = aRepository()
    const app = appOn(repository)

    const result = await app.messages.loadUnreadHistory(ROOM)

    expect(result).toEqual({ ok: true })
    const held = await repository.fetchRoomMessages(ROOM)
    expect(held.map(message => message.id)).toEqual([
      '$read',
      '$unread',
      '$then',
      '$latest'
    ])
  })

  it('says when the history could not be read', async () => {
    const repository = aRepository()
    repository.saveUnreadHistory = () =>
      Promise.resolve({ ok: false, error: 'request_failed' })

    const result = await appOn(repository).messages.loadUnreadHistory(ROOM)

    expect(result).toEqual({ ok: false, error: 'request_failed' })
  })
})
