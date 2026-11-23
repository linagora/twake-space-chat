// Clément, 2026-11-23: a reaction toggled shows at once, in the thread too,
// and comes back as it was when the server refuses it.
import { QueryClient } from '@tanstack/react-query'

import { type Message, type Reaction } from '@/domain/message'
import { type Result } from '@/domain/result'
import { aMessage } from '@/test/builders'

import { chatKeys } from './queries'
import { toggleReactionAtOnce } from './toggleReactionAtOnce'

const ACCOUNT = '@me:t'
const ROOM = '!room:t'
const where = { accountKey: ACCOUNT, roomId: ROOM, userId: '@me:t' }
const bob = { userId: '@bob:t', name: 'Bob', avatarUrl: null }

const replies = (): readonly Message[] => [
  aMessage({ id: '$root' }),
  aMessage({
    id: '$reply',
    reactions: [{ key: '👍', count: 1, ownReactionId: null, senders: [bob] }]
  })
]

/** A send the spec answers when it chooses. */
const held = (): {
  send: () => Promise<Result<string>>
  answer: (result: Result<string>) => void
} => {
  const { promise, resolve } = Promise.withResolvers<Result<string>>()
  return { send: () => promise, answer: resolve }
}

const thumbOf = (client: QueryClient, roomId = ROOM): Reaction | undefined =>
  client
    .getQueryData<readonly Message[]>(chatKeys.thread(ACCOUNT, roomId, '$root'))
    ?.find(message => message.id === '$reply')?.reactions[0]

describe('toggleReactionAtOnce, a message shown in a thread', () => {
  it('shows the user’s reaction in the thread before the server answers', async () => {
    const client = new QueryClient()
    client.setQueryData(chatKeys.thread(ACCOUNT, ROOM, '$root'), replies())
    const { send, answer } = held()

    const done = toggleReactionAtOnce(client, where, '$reply', '👍', send)

    expect(thumbOf(client)?.count).toBe(2)
    expect(thumbOf(client)?.ownReactionId).not.toBeNull()
    answer({ ok: true })
    await done
  })

  it('puts the thread back as it was when the server refuses the reaction', async () => {
    const client = new QueryClient()
    client.setQueryData(chatKeys.thread(ACCOUNT, ROOM, '$root'), replies())
    const { send, answer } = held()

    const done = toggleReactionAtOnce(client, where, '$reply', '👍', send)
    answer({ ok: false, error: 'network' })
    const result = await done

    expect(result.ok).toBe(false)
    expect(thumbOf(client)?.count).toBe(1)
    expect(thumbOf(client)?.ownReactionId).toBeNull()
  })

  it('leaves the threads of another room untouched', async () => {
    const client = new QueryClient()
    client.setQueryData(
      chatKeys.thread(ACCOUNT, '!other:t', '$root'),
      replies()
    )

    await toggleReactionAtOnce(client, where, '$reply', '👍', () =>
      Promise.resolve({ ok: true })
    )

    expect(thumbOf(client, '!other:t')?.count).toBe(1)
  })
})
