import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { type Message } from '@/domain/message'
import { aMessage } from '@/test/builders'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts, type ChatPorts } from '@/test/fakes/chatPorts'

import {
  makeFetchMessageReaders,
  makeFetchMessageVersions,
  makeFetchPins,
  makeFetchSavedMessages,
  makeForwardMessage,
  makeIgnorePerson,
  makeReportMessage,
  makeSetPinned,
  makeSetSaved
} from './messageExtras'

const makeMessage = (id: string, senderId: string): Message =>
  aMessage({ id, senderId, senderName: senderId, text: `text of ${id}` })

const setup = (): ChatPorts<InMemoryChatRepository> & {
  analytics: InMemoryAnalytics
} => ({
  ...chatPorts(
    new InMemoryChatRepository({
      messages: {
        '!a': [makeMessage('$1', '@pierre:t'), makeMessage('$2', '@marie:t')]
      }
    })
  ),
  analytics: new InMemoryAnalytics()
})

describe('ignorePerson', () => {
  it('hides the messages of a person, then shows them again, never saying who', async () => {
    const deps = setup()
    const ignore = makeIgnorePerson(deps)

    await ignore('@pierre:t', true, 'pointer')
    expect(
      (await deps.chatRepository.fetchRoomMessages('!a')).map(m => m.id)
    ).toEqual(['$2'])

    await ignore('@pierre:t', false, 'pointer')
    expect(await deps.chatRepository.fetchRoomMessages('!a')).toHaveLength(2)
    expect(JSON.stringify(deps.analytics.events)).not.toContain('pierre')
  })

  it('says when the server refuses', async () => {
    const deps = setup()
    deps.chatRepository.failSendingWith('request_failed')

    const result = await makeIgnorePerson(deps)('@pierre:t', true, 'pointer')

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(deps.analytics.events.at(-1)).toEqual({
      name: 'person_ignore_failed',
      errorCode: 'request_failed'
    })
  })
})

describe('reportMessage', () => {
  it('reports with the reason given, which analytics never see', async () => {
    const deps = setup()

    await makeReportMessage(deps)('!a', '$1', '  Spam  ', 'keyboard')

    expect(deps.chatRepository.reports).toEqual([
      { roomId: '!a', messageId: '$1', reason: 'Spam' }
    ])
    expect(deps.analytics.events).toEqual([
      {
        name: 'message_reported',
        roomId: '!a',
        hasReason: true,
        input: 'keyboard'
      }
    ])
  })
})

describe('forwardMessage', () => {
  it('sends the message to the chosen conversation', async () => {
    const deps = setup()

    const result = await makeForwardMessage(deps)('!a', '$1', '!b', 'pointer')

    expect(result).toEqual({ ok: true })
    expect(deps.chatRepository.forwards).toEqual([
      { fromRoomId: '!a', messageId: '$1', toRoomId: '!b' }
    ])
  })
})

describe('saved messages', () => {
  it('saves, lists the newest first, forgets, and tracks it', async () => {
    const deps = setup()
    const setSaved = makeSetSaved(deps)
    const fetchSaved = makeFetchSavedMessages(deps)

    await setSaved('!a', '$1', true, 'pointer')
    await setSaved('!a', '$2', true, 'pointer')
    expect((await fetchSaved()).map(saved => saved.eventId)).toEqual([
      '$2',
      '$1'
    ])

    await setSaved('!a', '$2', false, 'pointer')
    expect((await fetchSaved()).map(saved => saved.eventId)).toEqual(['$1'])
    expect(deps.analytics.events[0]).toMatchObject({
      name: 'message_saved',
      isSaved: true
    })
  })
})

describe('pins', () => {
  it('pins messages, the last pinned first, and unpins them', async () => {
    const deps = setup()
    const setPinned = makeSetPinned(deps)
    const fetchPins = makeFetchPins(deps)

    await setPinned('!a', ['$1'], true, 'pointer')
    await setPinned('!a', ['$2'], true, 'pointer')
    expect((await fetchPins('!a')).messages.map(m => m.id)).toEqual([
      '$2',
      '$1'
    ])

    await setPinned('!a', ['$2'], false, 'pointer')
    expect((await fetchPins('!a')).messages.map(m => m.id)).toEqual(['$1'])
  })

  it('pins several messages in one update', async () => {
    const deps = setup()
    await makeSetPinned(deps)('!a', ['$1', '$2'], true, 'pointer')
    expect((await makeFetchPins(deps)('!a')).messages.map(m => m.id)).toEqual([
      '$2',
      '$1'
    ])
    expect(deps.analytics.events[0]).toMatchObject({
      name: 'message_pinned',
      count: 2
    })
  })

  it('fails for a member who may not pin', async () => {
    const deps = setup()
    deps.chatRepository.canChangePins = false

    const result = await makeSetPinned(deps)('!a', ['$1'], true, 'pointer')

    expect(result.ok).toBe(false)
    expect(deps.analytics.events.at(-1)).toMatchObject({
      name: 'message_pin_failed'
    })
  })
})

describe('message details', () => {
  it('gives the versions of a corrected message and counts them', async () => {
    const deps = setup()
    deps.chatRepository.versions.set('$1', [
      { text: 'Helo', sentAt: 1 },
      { text: 'Hello', sentAt: 2 }
    ])

    const versions = await makeFetchMessageVersions(deps)('!a', '$1', 'pointer')

    expect(versions.map(version => version.text)).toEqual(['Helo', 'Hello'])
    expect(deps.analytics.events[0]).toMatchObject({ versionCount: 2 })
  })

  it('gives who read a message and counts them', async () => {
    const deps = setup()
    const marie = {
      userId: '@marie:t',
      name: 'Marie',
      avatarUrl: null,
      readAt: 1000
    }
    deps.chatRepository.readers.set('$1', [marie])

    const readers = await makeFetchMessageReaders(deps)('!a', '$1', 'pointer')

    expect(readers).toEqual([marie])
    expect(deps.analytics.events[0]).toMatchObject({ readerCount: 1 })
  })
})
