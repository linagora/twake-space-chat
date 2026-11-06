// One suite of behaviours for `ServerSearch`, run against the in-memory fake
// (`npm test`) and against the Matrix adapter on Synapse (`npm run
// test:integration`). A bug from a gap between the two adds a case here.
import { type ServerSearch } from '@/application/ports/ServerSearch'
import { type IndexedMessage } from '@/domain/search'

export interface ServerSearchSubject {
  /** The port of the user under test. */
  port: ServerSearch
  /** The user of the port. */
  userId: string
  /** A new room of the user, in the clear. */
  makeRoom(): Promise<string>
  /** The user sends this text to the room. */
  send(roomId: string, text: string): Promise<void>
  /**
   * Polls until `read` gives a value: the server indexes what it receives,
   * the fake answers at once.
   */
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

  /** The matches of the room, once the server found at least one. */
  const settledMatches = (
    roomId: string,
    query: string
  ): Promise<readonly IndexedMessage[]> =>
    subject.settle(async () => {
      const found = await port.fetchMatches(roomId, query)
      return found.length > 0 ? found : null
    })

  it('finds the messages of the room that hold the word, with their author and time', async () => {
    const roomId = await subject.makeRoom()
    await subject.send(roomId, 'the owner signs the lease')
    await subject.send(roomId, 'lunch at noon')

    const found = await settledMatches(roomId, 'owner')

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
    // Both are on the server before the question
    await settledMatches(otherRoomId, 'owner')

    const found = await settledMatches(roomId, 'owner')

    expect(found.map(message => [message.roomId, message.text])).toEqual([
      [roomId, 'the owner of this room']
    ])
  })

  it('finds nothing when no message holds the word', async () => {
    const roomId = await subject.makeRoom()
    await subject.send(roomId, 'lunch at noon')
    // The message is on the server: the next answer is not a delay
    await settledMatches(roomId, 'lunch')

    expect(await port.fetchMatches(roomId, 'owner')).toEqual([])
  })
}
