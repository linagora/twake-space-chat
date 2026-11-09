// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
import { type Message } from '@/domain/message'
import { DEFAULT_SETTINGS } from '@/domain/notifications'

import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

const RUN = String(Date.now())

/** Edits and reactions are relations: encrypted, the worst case. */
describe('message actions in an encrypted room of a real Synapse', () => {
  let author: ChatUser
  let reader: ChatUser
  let roomId: string

  const readerSees = (match: (message: Message) => boolean): Promise<Message> =>
    waitFor(async () => {
      const view = await reader.app.messages.fetchChatView(roomId)
      return view?.messages.find(match)
    })

  beforeAll(async () => {
    author = await startUser(`author${RUN}`)
    reader = await startUser(`reader${RUN}`)
    roomId = await makeSharedRoom(author, reader, true)
  }, 120_000)

  afterAll(() => {
    author.chat.stop()
    reader.chat.stop()
  })

  it('shows an edit to the other user in place of the first text', async () => {
    await author.app.messages.sendMessage(roomId, 'helo', { input: 'keyboard' })
    const sent = await readerSees(message => message.text === 'helo')

    const result = await author.app.messages.editMessage(
      roomId,
      sent.id,
      'hello',
      'keyboard'
    )
    const edited = await readerSees(
      message => message.id === sent.id && message.isEdited
    )
    const view = await reader.app.messages.fetchChatView(roomId)

    expect(result).toEqual({ ok: true })
    expect(edited.text).toBe('hello')
    expect(
      view?.messages.filter(message => message.id === sent.id)
    ).toHaveLength(1)
  })

  it('counts a reaction of the other user, then lets them take it back', async () => {
    const target = await readerSees(message => message.text === 'hello')

    await reader.app.messages.toggleReaction(
      roomId,
      target.id,
      '🎉',
      [],
      'pointer'
    )
    const reacted = await waitFor(async () => {
      const view = await author.app.messages.fetchChatView(roomId)
      return view?.messages.find(
        message => message.id === target.id && message.reactions.length > 0
      )
    })
    const own = await readerSees(
      message =>
        message.id === target.id &&
        message.reactions[0]?.ownReactionId !== null &&
        message.reactions.length > 0
    )
    await reader.app.messages.toggleReaction(
      roomId,
      target.id,
      '🎉',
      own.reactions,
      'pointer'
    )
    const cleared = await waitFor(async () => {
      const view = await author.app.messages.fetchChatView(roomId)
      return view?.messages.find(
        message => message.id === target.id && message.reactions.length === 0
      )
    })

    expect(reacted.reactions).toMatchObject([
      { key: '🎉', count: 1, ownReactionId: null }
    ])
    expect(reacted.reactions[0]?.senders).toHaveLength(1)
    expect(cleared.reactions).toEqual([])
  })

  it('quotes the answered message in a reply', async () => {
    const question = await readerSees(message => message.text === 'hello')

    await reader.app.messages.sendMessage(roomId, 'hi!', {
      input: 'keyboard',
      replyToId: question.id
    })
    const answer = await waitFor(async () => {
      const view = await author.app.messages.fetchChatView(roomId)
      return view?.messages.find(message => message.text === 'hi!')
    })

    expect(answer.replyTo).toMatchObject({
      messageId: question.id,
      text: 'hello'
    })
  })

  it('reacts to a message sent a moment ago, before the server confirmed it', async () => {
    void author.app.messages.sendMessage(roomId, 'just sent', {
      input: 'keyboard'
    })
    const pending = await waitFor(async () => {
      const view = await author.app.messages.fetchChatView(roomId)
      return view?.messages.find(message => message.text === 'just sent')
    })

    const result = await author.app.messages.toggleReaction(
      roomId,
      pending.id,
      '👍',
      [],
      'pointer'
    )
    const seen = await readerSees(
      message => message.text === 'just sent' && message.reactions.length > 0
    )

    expect(result).toEqual({ ok: true })
    expect(seen.reactions[0]).toMatchObject({ key: '👍', count: 1 })
  })

  it('shows the other user as typing, then not', async () => {
    const authorName = author.chat.client.getUserId() ?? ''

    author.app.messages.notifyTyping(roomId, true)
    const typing = await waitFor(async () => {
      const names = await reader.app.messages.fetchTypingNames(roomId)
      return names.length > 0 ? names : null
    })
    author.app.messages.notifyTyping(roomId, false)
    await waitFor(async () =>
      (await reader.app.messages.fetchTypingNames(roomId)).length === 0
        ? true
        : null
    )

    expect(typing).toEqual([expect.stringContaining(authorName.slice(1, 7))])
  })

  it('mentions a member found in the list: the other user counts a mention', async () => {
    const readerId = reader.chat.client.getUserId() ?? ''
    const members = await author.app.members.fetchMembers(roomId)
    const target = members.find(member => member.userId === readerId)

    await author.app.messages.sendMessage(
      roomId,
      `${target?.name ?? ''} can you check?`,
      {
        input: 'keyboard',
        mentions: target ? [{ userId: target.userId, name: target.name }] : []
      }
    )
    const room = await waitFor(async () =>
      (await reader.app.rooms.fetchRoomList()).find(
        entry => entry.room.id === roomId && entry.unread.mentionCount > 0
      )
    )

    expect(members.map(member => member.userId)).toContain(readerId)
    expect(room.unread.mentionCount).toBe(1)
  })

  it('marks a room unread, and counts only mentions once it is muted', async () => {
    const unreadOf = async (): Promise<number> =>
      (await reader.app.rooms.fetchRoomList()).find(
        entry => entry.room.id === roomId
      )?.unread.unreadCount ?? -1
    // Marked, at no count: the row shows a dot (Clément, 2026-11-09)
    const isMarked = async (): Promise<boolean> =>
      (await reader.app.rooms.fetchRoomList()).find(
        entry => entry.room.id === roomId
      )?.unread.isMarkedUnread === true
    await reader.app.rooms.markRoomAsRead(roomId, 'pointer')
    await waitFor(async () => ((await unreadOf()) === 0 ? true : null))

    await reader.app.rooms.markRoomAsUnread(roomId, 'pointer')
    await waitFor(async () => ((await isMarked()) ? true : null))
    expect(await unreadOf()).toBe(0)
    await reader.app.rooms.markRoomAsRead(roomId, 'pointer')
    await waitFor(async () => ((await unreadOf()) === 0 ? true : null))

    await reader.app.rooms.setNotificationLevel(roomId, 'mentions', 'pointer')
    await waitFor(async () =>
      (await reader.chat.repository.roomList.fetchRoomFlags(roomId))
        .notificationLevel === 'mentions'
        ? true
        : null
    )
    await author.app.messages.sendMessage(roomId, 'nobody named here', {
      input: 'keyboard'
    })
    await readerSees(message => message.text === 'nobody named here')

    expect(await unreadOf()).toBe(0)
    await reader.app.rooms.setNotificationLevel(roomId, 'all', 'pointer')
  })

  it('mentions someone in a thread: they count a mention there', async () => {
    const readerId = reader.chat.client.getUserId() ?? ''
    const target = (await author.app.members.fetchMembers(roomId)).find(
      member => member.userId === readerId
    )
    await author.app.messages.sendMessage(roomId, 'thread root for mentions', {
      input: 'keyboard'
    })
    const root = await readerSees(
      message => message.text === 'thread root for mentions'
    )
    await reader.app.rooms.markRoomAsRead(roomId, 'pointer')

    await author.app.threads.replyInThread(
      roomId,
      root.id,
      `${target?.name ?? ''} please review`,
      {
        input: 'keyboard',
        mentions: target ? [{ userId: target.userId, name: target.name }] : []
      }
    )
    const room = await waitFor(async () =>
      (await reader.app.rooms.fetchRoomList()).find(
        entry => entry.room.id === roomId && entry.unread.mentionCount > 0
      )
    )

    expect(room.unread.mentionCount).toBe(1)
  })

  it('saves the notification defaults of the account in its push rules', async () => {
    const quietGroups = { ...DEFAULT_SETTINGS, groups: 'mentions' } as const

    const saved = await reader.app.notifications.saveNotificationSettings(
      quietGroups,
      'pointer'
    )
    const read = await waitFor(async () => {
      const settings =
        await reader.app.notifications.fetchNotificationSettings()
      return settings.groups === 'mentions' ? settings : null
    })
    await reader.app.notifications.saveNotificationSettings(
      DEFAULT_SETTINGS,
      'pointer'
    )

    expect(saved).toEqual({ ok: true })
    expect(read).toEqual(quietGroups)
  })

  it('lists a mention of an encrypted room in the activity, readable', async () => {
    const readerId = reader.chat.client.getUserId() ?? ''

    await author.app.messages.sendMessage(roomId, 'activity check', {
      input: 'keyboard',
      mentions: [{ userId: readerId, name: 'activity' }]
    })
    const activity = await waitFor(async () => {
      const found = await reader.app.notifications.fetchActivity()
      return found.mentions.some(
        entry => entry.message.text === 'activity check'
      )
        ? found
        : null
    })

    expect(activity.mentions[0]).toMatchObject({
      roomId,
      message: { text: 'activity check' }
    })
  })

  it('shows a deleted message as deleted to the other user', async () => {
    const target = await readerSees(message => message.text === 'hello')

    const result = await author.app.messages.deleteMessage(
      roomId,
      target.id,
      'pointer'
    )
    // The list says a message was deleted rather than hide it
    const deleted = await readerSees(
      message => message.id === target.id && message.notice === 'deleted'
    )

    expect(result).toEqual({ ok: true })
    expect(deleted.text).toBe('')
  })
})
