import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/adapters/memory/InMemoryChatRepository'

import {
  makeDeleteMessage,
  makeEditMessage,
  makeToggleReaction
} from './messageActions'

const setup = (): {
  chatRepository: InMemoryChatRepository
  analytics: InMemoryAnalytics
} => ({
  chatRepository: new InMemoryChatRepository({}),
  analytics: new InMemoryAnalytics()
})

describe('editMessage', () => {
  it('saves the trimmed text and tracks its success', async () => {
    const deps = setup()
    const editMessage = makeEditMessage(deps)

    const result = await editMessage('!a', '$m', ' fixed ', 'keyboard')

    expect(result).toEqual({ ok: true })
    expect(deps.chatRepository.edits).toEqual([
      { roomId: '!a', messageId: '$m', text: 'fixed' }
    ])
    expect(deps.analytics.events).toEqual([
      { name: 'message_edited', roomId: '!a', input: 'keyboard' },
      { name: 'message_edit_succeeded', roomId: '!a' }
    ])
  })

  it('refuses to empty a message: deleting is another action', async () => {
    const deps = setup()

    const result = await makeEditMessage(deps)('!a', '$m', '  ', 'keyboard')

    expect(result).toEqual({ ok: false, error: 'empty_message' })
    expect(deps.chatRepository.edits).toEqual([])
  })
})

describe('deleteMessage', () => {
  it('redacts the message and tracks a failure', async () => {
    const deps = setup()
    deps.chatRepository.failSendingWith('request_failed')

    const result = await makeDeleteMessage(deps)('!a', '$m', 'pointer')

    expect(result).toEqual({ ok: false, error: 'request_failed' })
    expect(deps.analytics.events.at(-1)).toEqual({
      name: 'message_delete_failed',
      roomId: '!a',
      errorCode: 'request_failed'
    })
  })
})

describe('toggleReaction', () => {
  it('adds a reaction the user has not given', async () => {
    const deps = setup()
    const toggle = makeToggleReaction(deps)

    await toggle(
      '!a',
      '$m',
      '👍',
      [{ key: '👍', count: 2, ownReactionId: null }],
      'pointer'
    )

    expect(deps.chatRepository.reactions).toEqual([
      { roomId: '!a', messageId: '$m', key: '👍' }
    ])
    expect(deps.analytics.events[0]).toMatchObject({ isAdded: true })
  })

  it('takes back the reaction the user already gave', async () => {
    const deps = setup()
    const toggle = makeToggleReaction(deps)

    await toggle(
      '!a',
      '$m',
      '👍',
      [{ key: '👍', count: 1, ownReactionId: '$mine' }],
      'pointer'
    )

    expect(deps.chatRepository.reactions).toEqual([])
    expect(deps.chatRepository.redactions).toEqual([
      { roomId: '!a', eventId: '$mine' }
    ])
    expect(deps.analytics.events[0]).toMatchObject({ isAdded: false })
  })
})
