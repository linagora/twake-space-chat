// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { type Message } from '@/domain/message'

import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())
const TEXT_BYTES = new TextEncoder().encode('forwarded file')

/** What the client holds of the `m.tag` account data of a room. */
const tagsOf = (user: ChatUser, roomId: string): string[] =>
  Object.keys(
    (user.chat.client.getRoom(roomId)?.getAccountData('m.tag')?.getContent()
      .tags as object | undefined) ?? {}
  )

describe('favourites, pins, forwards and the like on a real Synapse', () => {
  let author: ChatUser
  let reader: ChatUser
  let encryptedRoomId: string
  let plainRoomId: string

  const sees = (
    user: ChatUser,
    roomId: string,
    match: (message: Message) => boolean
  ): Promise<Message> =>
    waitFor(async () => {
      const view = await user.app.messages.fetchChatView(roomId)
      return view?.messages.find(match)
    })

  beforeAll(async () => {
    author = await startUser(`extrasa${RUN}`)
    reader = await startUser(`extrasr${RUN}`)
    encryptedRoomId = await makeSharedRoom(author, reader, true)
    plainRoomId = await makeSharedRoom(author, reader, false)
  }, 120_000)

  afterAll(() => {
    author.chat.stop()
    reader.chat.stop()
  })

  it('files a room among the favourites, then low priority, through the sync', async () => {
    // Never tagged: taking the tags off still answers
    expect(
      await author.app.rooms.setRoomTag(plainRoomId, null, 'pointer')
    ).toEqual({
      ok: true
    })

    await author.app.rooms.setRoomTag(encryptedRoomId, 'favourite', 'pointer')
    await waitFor(() =>
      Promise.resolve(tagsOf(author, encryptedRoomId).join() === 'm.favourite')
    )
    await author.app.rooms.setRoomTag(
      encryptedRoomId,
      'low_priority',
      'pointer'
    )
    await waitFor(() =>
      Promise.resolve(
        tagsOf(author, encryptedRoomId).join() === 'm.lowpriority'
      )
    )
    const list = await author.app.rooms.fetchRoomList()

    expect(list.find(entry => entry.room.id === encryptedRoomId)?.tag).toBe(
      'low_priority'
    )
  })

  it('hides the messages of an ignored person, then shows them again', async () => {
    await reader.app.messages.sendMessage(plainRoomId, 'from the reader', {
      input: 'keyboard'
    })
    await sees(
      author,
      plainRoomId,
      message => message.text === 'from the reader'
    )
    const readerId = reader.chat.client.getUserId() ?? ''

    expect(
      await author.app.members.ignorePerson(readerId, true, 'pointer')
    ).toEqual({
      ok: true
    })
    const hidden = await author.app.messages.fetchChatView(plainRoomId)
    await author.app.members.ignorePerson(readerId, false, 'pointer')

    expect(
      hidden?.messages.some(message => message.text === 'from the reader')
    ).toBe(false)
    expect(await author.app.members.fetchIgnoredUsers()).toEqual([])
  })

  it('reports a message of someone else to the server', async () => {
    const message = await sees(
      author,
      plainRoomId,
      candidate => candidate.text === 'from the reader'
    )

    expect(
      await author.app.messages.reportMessage(
        plainRoomId,
        message.id,
        '',
        'pointer'
      )
    ).toEqual({ ok: true })
  })

  it('forwards a text to another room', async () => {
    await author.app.messages.sendMessage(encryptedRoomId, 'pass it on', {
      input: 'keyboard'
    })
    const text = await sees(
      author,
      encryptedRoomId,
      message => message.text === 'pass it on'
    )

    expect(
      await author.app.messages.forwardMessage(
        encryptedRoomId,
        text.id,
        plainRoomId,
        'pointer'
      )
    ).toEqual({ ok: true })
    await sees(reader, plainRoomId, message => message.text === 'pass it on')
  })

  it('forwards an encrypted file, which the other room reads', async () => {
    await author.app.attachments.sendAttachment(
      encryptedRoomId,
      { name: 'note.txt', mimeType: 'text/plain', data: TEXT_BYTES },
      { input: 'pointer' }
    )
    const file = await sees(
      author,
      encryptedRoomId,
      message => message.attachment?.name === 'note.txt'
    )

    await author.app.messages.forwardMessage(
      encryptedRoomId,
      file.id,
      plainRoomId,
      'pointer'
    )
    const forwarded = await sees(
      reader,
      plainRoomId,
      message => message.attachment?.name === 'note.txt'
    )
    const content = await reader.app.attachments.openAttachment(
      plainRoomId,
      forwarded.id,
      'pointer'
    )

    expect(content.ok && new TextDecoder().decode(content.data)).toBe(
      'forwarded file'
    )
  })

  it('pins messages, the last pinned first, also for a device that never held them', async () => {
    await author.app.messages.sendMessage(plainRoomId, 'pin me first', {
      input: 'keyboard'
    })
    await author.app.messages.sendMessage(plainRoomId, 'pin me second', {
      input: 'keyboard'
    })
    const first = await sees(
      author,
      plainRoomId,
      m => m.text === 'pin me first'
    )
    const second = await sees(
      author,
      plainRoomId,
      m => m.text === 'pin me second'
    )
    // Both at once: neither may overwrite the list of the other
    await Promise.all([
      author.app.messages.setPinned(plainRoomId, [first.id], true, 'pointer'),
      author.app.messages.setPinned(plainRoomId, [second.id], true, 'pointer')
    ])
    // Past the first sync of a new device (20 events)
    for (let index = 0; index < 25; index += 1) {
      await author.app.messages.sendMessage(
        plainRoomId,
        `filler ${String(index)}`,
        {
          input: 'keyboard'
        }
      )
    }

    const pins = await waitFor(async () => {
      const read = await reader.app.messages.fetchPins(plainRoomId)
      return read.messages.length === 2 ? read : null
    })
    const newDevice = await startUser(`extrasr${RUN}`, { isNewDevice: true })
    await newDevice.app.rooms.openRoom(plainRoomId, 'pointer')
    const fetched = await waitFor(async () => {
      const read = await newDevice.app.messages.fetchPins(plainRoomId)
      return read.messages.length === 2 ? read : null
    })
    newDevice.chat.stop()

    expect(pins.messages.map(message => message.text)).toEqual([
      'pin me second',
      'pin me first'
    ])
    // A member at the default level may not pin in a room the app made
    expect(pins.canChange).toBe(false)
    expect(fetched.messages.map(message => message.text)).toEqual([
      'pin me second',
      'pin me first'
    ])
  }, 120_000)

  it('gives every version of a message corrected twice, oldest first', async () => {
    await author.app.messages.sendMessage(encryptedRoomId, 'v1', {
      input: 'keyboard'
    })
    const sent = await sees(author, encryptedRoomId, m => m.text === 'v1')
    await author.app.messages.editMessage(
      encryptedRoomId,
      sent.id,
      'v2',
      'keyboard'
    )
    await author.app.messages.editMessage(
      encryptedRoomId,
      sent.id,
      'v3',
      'keyboard'
    )
    await sees(
      reader,
      encryptedRoomId,
      m => m.id === sent.id && m.text === 'v3'
    )

    const versions = await reader.app.messages.fetchMessageVersions(
      encryptedRoomId,
      sent.id,
      'pointer'
    )

    expect(versions.map(version => version.text)).toEqual(['v1', 'v2', 'v3'])
  })

  it('says who has read a message, its author left out', async () => {
    await author.app.messages.sendMessage(encryptedRoomId, 'read me', {
      input: 'keyboard'
    })
    const sent = await sees(author, encryptedRoomId, m => m.text === 'read me')
    await sees(reader, encryptedRoomId, m => m.text === 'read me')
    await reader.app.rooms.markRoomAsRead(encryptedRoomId, 'pointer')

    const readers = await waitFor(async () => {
      const read = await author.app.messages.fetchMessageReaders(
        encryptedRoomId,
        sent.id,
        'pointer'
      )
      return read.length > 0 ? read : null
    })

    expect(readers.map(reader => reader.userId)).toEqual([
      reader.chat.client.getUserId()
    ])
  })
})
