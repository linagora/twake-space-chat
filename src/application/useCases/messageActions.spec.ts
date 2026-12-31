import { InMemoryAnalytics } from '@/adapters/memory/InMemoryAnalytics'
import { InMemoryChatRepository } from '@/test/fakes/InMemoryChatRepository'
import { chatPorts, type ChatPorts } from '@/test/fakes/chatPorts'

import {
  makeDeleteMessage,
  makeDiscardMessage,
  makeRetryMessage,
  makeEditMessage,
  makeToggleReaction
} from './messageActions'

const setup = (): ChatPorts<InMemoryChatRepository> & {
  analytics: InMemoryAnalytics
} => ({
  ...chatPorts(new InMemoryChatRepository({})),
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

describe('deleteMessage of a page that closes', () => {
  const closing = { isPageClosing: true }

  it('is asked by the page itself', async () => {
    const deps = setup()
    const saveRedaction = jest.fn().mockResolvedValue({ ok: true })
    const lastRequests = { saveRedaction }

    await makeDeleteMessage({ ...deps, lastRequests })(
      '!a',
      '$m',
      'pointer',
      closing
    )

    expect(saveRedaction).toHaveBeenCalledWith('!a', '$m', undefined)
    expect(deps.chatRepository.redactions).toEqual([])
  })

  it('goes through the worker for a message without its id yet', async () => {
    const deps = setup()
    const lastRequests = { saveRedaction: jest.fn() }

    await makeDeleteMessage({ ...deps, lastRequests })(
      '!a',
      '~!a:m1',
      'pointer',
      closing
    )

    expect(lastRequests.saveRedaction).not.toHaveBeenCalled()
    expect(deps.chatRepository.redactions).toHaveLength(1)
  })
})

describe('deleteMessage of someone else', () => {
  it('passes the reason on and tracks that it is not the own message', async () => {
    const deps = setup()

    await makeDeleteMessage(deps)('!a', '$m', 'pointer', {
      own: false,
      reason: 'spam'
    })

    expect(deps.chatRepository.redactions).toEqual([
      { roomId: '!a', eventId: '$m', reason: 'spam' }
    ])
    expect(deps.analytics.events[0]).toEqual({
      name: 'message_deleted',
      roomId: '!a',
      own: false,
      input: 'pointer'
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
      [{ key: '👍', count: 2, ownReactionId: null, senders: [] }],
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
      [{ key: '👍', count: 1, ownReactionId: '$mine', senders: [] }],
      'pointer'
    )

    expect(deps.chatRepository.reactions).toEqual([])
    expect(deps.chatRepository.redactions).toEqual([
      { roomId: '!a', eventId: '$mine' }
    ])
    expect(deps.analytics.events[0]).toMatchObject({ isAdded: false })
  })

  it('joins the chip of the same emoji spelled another way', async () => {
    const deps = setup()
    const toggle = makeToggleReaction(deps)

    await toggle(
      '!a',
      '$m',
      '👍',
      [{ key: '👍\uFE0F', count: 2, ownReactionId: null, senders: [] }],
      'pointer'
    )
    await toggle(
      '!a',
      '$m',
      '👍',
      [{ key: '👍\uFE0F', count: 1, ownReactionId: '$mine', senders: [] }],
      'pointer'
    )

    expect(deps.chatRepository.reactions).toEqual([
      { roomId: '!a', messageId: '$m', key: '👍\uFE0F' }
    ])
    expect(deps.chatRepository.redactions).toEqual([
      { roomId: '!a', eventId: '$mine' }
    ])
  })

  it('takes back the user’s own though another entry of the same emoji comes first', async () => {
    const deps = setup()
    const toggle = makeToggleReaction(deps)

    await toggle(
      '!a',
      '$m',
      '👍',
      [
        { key: '👍', count: 1, ownReactionId: null, senders: [] },
        { key: '👍️', count: 1, ownReactionId: '$mine', senders: [] }
      ],
      'pointer'
    )

    expect(deps.chatRepository.reactions).toEqual([])
    expect(deps.chatRepository.redactions).toEqual([
      { roomId: '!a', eventId: '$mine' }
    ])
    expect(deps.analytics.events[0]).toMatchObject({ isAdded: false })
  })
})

describe('retryMessage and discardMessage', () => {
  it('sends a failed message again, or gives it up', async () => {
    const deps = setup()

    await makeRetryMessage(deps)('!a', '~local1', 'pointer')
    await makeDiscardMessage(deps)('!a', '~local2', 'pointer')

    expect(deps.chatRepository.resent).toEqual(['~local1'])
    expect(deps.chatRepository.discarded).toEqual(['~local2'])
    expect(deps.analytics.events.map(event => event.name)).toEqual([
      'message_retried',
      'message_send_succeeded',
      'message_discarded'
    ])
  })
})
