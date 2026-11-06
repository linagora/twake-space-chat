import { type Message, type RoomInfo } from '@/domain/message'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts } from '@/test/fakes/chatPorts'

import { makeFetchChatView } from './fetchChatView'
import { makeLoadNewerMessages } from './loadNewerMessages'

// After a jump to a message far back (a pin, a link), the reader scrolls
// down: the messages below it come page by page until the latest
// (Clément, 2026-11-06)

const INFO: RoomInfo = {
  roomId: '!a',
  name: 'A',
  avatarUrl: null,
  memberCount: 1,
  description: null,
  shareAlias: null,
  notificationLevel: 'all'
}

const makeMessage = (id: string): Message => aMessage({ id, text: id })

/** `$far`, two pages above the latest message `$4`. */
function farRoom(): InMemoryChatRepository {
  return new InMemoryChatRepository({
    infos: [INFO],
    messages: { '!a': [makeMessage('$4')] },
    olderPages: {
      '!a': [[makeMessage('$far')], [makeMessage('$2')], [makeMessage('$3')]]
    }
  })
}

const idsOf = (messages: readonly Message[] | undefined): string[] =>
  (messages ?? []).map(message => message.id)

describe('loadNewerMessages', () => {
  it('adds the newer page below a message far back, until the latest', async () => {
    const chatRepository = farRoom()
    const loadNewerMessages = makeLoadNewerMessages({
      ...chatPorts(chatRepository)
    })
    const fetchChatView = makeFetchChatView({ ...chatPorts(chatRepository) })

    const first = await fetchChatView('!a', '$far')
    const result = await loadNewerMessages('!a', '$far')
    const second = await fetchChatView('!a', '$far')
    await loadNewerMessages('!a', '$far')
    await loadNewerMessages('!a', '$far')
    const last = await fetchChatView('!a', '$far')

    expect(idsOf(first?.messages)).toEqual(['$far'])
    expect(first?.hasNewerMessages).toBe(true)
    expect(result).toEqual({ ok: true })
    expect(idsOf(second?.messages)).toEqual(['$far', '$2'])
    expect(idsOf(last?.messages)).toEqual(['$far', '$2', '$3', '$4'])
    expect(last?.hasNewerMessages).toBe(false)
  })

  it('leaves the reader at the latest view once it is joined', async () => {
    const chatRepository = farRoom()
    const loadNewerMessages = makeLoadNewerMessages({
      ...chatPorts(chatRepository)
    })
    const fetchChatView = makeFetchChatView({ ...chatPorts(chatRepository) })
    await fetchChatView('!a', '$far')
    for (let page = 0; page < 3; page += 1) {
      await loadNewerMessages('!a', '$far')
    }

    const latest = await fetchChatView('!a')

    expect(idsOf(latest?.messages)).toEqual(['$far', '$2', '$3', '$4'])
    expect(latest?.hasNewerMessages).toBe(false)
  })

  it('says a newer page could not be loaded', async () => {
    const chatRepository = farRoom()
    jest
      .spyOn(chatRepository, 'saveNewerMessages')
      .mockResolvedValue({ ok: false, error: 'request_failed' })
    const loadNewerMessages = makeLoadNewerMessages({
      ...chatPorts(chatRepository)
    })

    expect(await loadNewerMessages('!a', '$far')).toEqual({
      ok: false,
      error: 'request_failed'
    })
  })
})
