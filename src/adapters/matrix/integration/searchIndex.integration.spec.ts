// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())
const ANY = { senderId: null, since: null, hasFile: false }

describe('the search index of an encrypted room, on a real Synapse', () => {
  let author: ChatUser
  let reader: ChatUser
  let roomId: string

  beforeAll(async () => {
    author = await startUser(`indexa${RUN}`)
    reader = await startUser(`indexb${RUN}`)
    roomId = await makeSharedRoom(author, reader, true)
  }, 120_000)

  afterAll(() => {
    author.chat.stop()
    reader.chat.stop()
  })

  it('indexes what the reader decrypts, follows an edit and a deletion, and finds by author', async () => {
    await author.app.messages.sendMessage(roomId, 'the secret budget', {
      input: 'keyboard'
    })
    const indexed = await waitFor(() =>
      Promise.resolve(
        [...reader.searchIndex.entries.values()].find(
          entry => entry.text === 'the secret budget'
        )
      )
    )
    // The server holds ciphertext only: the reader found it decrypted
    const byAuthor = await reader.app.messages.searchMessages(
      roomId,
      { ...ANY, query: 'budget', senderId: author.chat.client.getUserId() },
      'keyboard'
    )

    await author.app.messages.editMessage(
      roomId,
      indexed.messageId,
      'the secret plan',
      'keyboard'
    )
    await waitFor(() =>
      Promise.resolve(
        reader.searchIndex.entries.get(indexed.messageId)?.text ===
          'the secret plan'
      )
    )
    await author.app.messages.deleteMessage(
      roomId,
      indexed.messageId,
      'pointer'
    )
    await waitFor(() =>
      Promise.resolve(!reader.searchIndex.entries.has(indexed.messageId))
    )

    expect(byAuthor.ok && byAuthor.messages.map(m => m.messageId)).toEqual([
      indexed.messageId
    ])
  }, 90_000)
})
