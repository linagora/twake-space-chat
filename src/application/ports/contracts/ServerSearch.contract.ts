import { type ServerSearch } from '@/application/ports/ServerSearch'
import { type IndexedMessage } from '@/domain/search'

export interface ServerSearchSubject {
  port: ServerSearch
  userId: string
  makeRoom(): Promise<string>
  send(roomId: string, text: string): Promise<void>
  settle<T>(read: () => Promise<T | null | undefined | false>): Promise<T>
}

export function describeServerSearchContract(
  make: () => Promise<ServerSearchSubject>
): void {
  let subject: ServerSearchSubject
  let port: ServerSearch

  beforeEach(async () => {
    subject = await make()
    port = subject.port
  })

  const settledMatches = (
    roomIds: readonly string[],
    query: string,
    count = 1
  ): Promise<{
    messages: readonly IndexedMessage[]
    next: string | null
  }> =>
    subject.settle(async () => {
      const page = await port.fetchMatches({ query, roomIds })
      return page.messages.length >= count ? page : null
    })

  it('finds the messages of the room that hold the word, with their author and time', async () => {
    const roomId = await subject.makeRoom()
    await subject.send(roomId, 'the owner signs the lease')
    await subject.send(roomId, 'lunch at noon')

    const { messages: found, next } = await settledMatches([roomId], 'owner')

    expect(next).toBeNull()
    expect(found).toHaveLength(1)
    const [message] = found
    expect(message).toMatchObject({
      roomId,
      senderId: subject.userId,
      text: 'the owner signs the lease'
    })
    expect(message?.messageId).toMatch(/^\$/)
    expect(message?.sentAt).toBeGreaterThan(0)
  })

  it('finds nothing outside the room it is asked about', async () => {
    const roomId = await subject.makeRoom()
    const otherRoomId = await subject.makeRoom()
    await subject.send(otherRoomId, 'the owner of the other room')
    await subject.send(roomId, 'the owner of this room')
    await settledMatches([otherRoomId], 'owner')

    const { messages: found } = await settledMatches([roomId], 'owner')

    expect(found.map(message => [message.roomId, message.text])).toEqual([
      [roomId, 'the owner of this room']
    ])
  })

  it('finds nothing when no message holds the word', async () => {
    const roomId = await subject.makeRoom()
    await subject.send(roomId, 'lunch at noon')
    await settledMatches([roomId], 'lunch')

    expect(
      await port.fetchMatches({ query: 'owner', roomIds: [roomId] })
    ).toEqual({ messages: [], next: null })
  })

  it('finds nothing when asked about no room', async () => {
    const roomId = await subject.makeRoom()
    await subject.send(roomId, 'the owner signs the lease')
    await settledMatches([roomId], 'owner')

    expect(await port.fetchMatches({ query: 'owner', roomIds: [] })).toEqual({
      messages: [],
      next: null
    })
  })

  it('searches several rooms at once, newest first, and no other room', async () => {
    const first = await subject.makeRoom()
    const second = await subject.makeRoom()
    const other = await subject.makeRoom()
    await subject.send(first, 'owner of the first')
    await subject.send(other, 'owner of a room not asked')
    await subject.send(second, 'owner of the second')

    const { messages } = await settledMatches([first, second], 'owner', 2)

    expect(messages.map(message => [message.roomId, message.text])).toEqual([
      [second, 'owner of the second'],
      [first, 'owner of the first']
    ])
  })

  it('gives 50 matches, then the rest on the next page', async () => {
    const roomId = await subject.makeRoom()
    for (let i = 1; i <= 51; i++) {
      await subject.send(roomId, `owner number ${String(i)}`)
    }

    const first = await settledMatches([roomId], 'owner', 50)
    expect(first.messages).toHaveLength(50)
    expect(first.messages[0]?.text).toBe('owner number 51')
    expect(first.next).not.toBeNull()

    const second = await port.fetchMatches({
      query: 'owner',
      roomIds: [roomId],
      after: first.next ?? ''
    })
    expect(second.messages.map(message => message.text)).toEqual([
      'owner number 1'
    ])
    expect(second.next).toBeNull()
  }, 120_000)
}
