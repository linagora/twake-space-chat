// Runs against the stack of e2e/docker: `e2e/scripts/start.sh` first.
//
// Report of Clément (ng, 2026-11-25): a mention of the Activity whose message
// is a reply in a thread opened the room at that reply (`?event=<reply>`);
// the room showed its history up to an hour before, without the own message
// the user had sent in the main timeline before the click, nor the later
// ones, until a reload. The main pane takes the reply as its anchor: the view
// it reads must still reach the latest messages of the main timeline, and
// say nothing lies below them.
import { EventType, MsgType, RelationType } from 'matrix-js-sdk'
import { type RoomMessageEventContent } from 'matrix-js-sdk/lib/@types/events'

import { makeSharedRoom, startUser, waitFor, type ChatUser } from './chatUsers'

let serial = 0
const uniqueName = (prefix: string): string => {
  serial += 1
  return `${prefix}${String(Date.now())}x${String(serial)}`
}

interface Scene {
  me: ChatUser
  other: ChatUser
  roomId: string
  rootId: string
  replyId: string
  /** The latest messages of the main timeline: own, then the other's. */
  latestIds: string[]
}

const started: ChatUser[] = []

async function sees(
  user: ChatUser,
  roomId: string,
  eventId: string
): Promise<void> {
  await waitFor(() =>
    Promise.resolve(user.chat.client.getRoom(roomId)?.findEventById(eventId))
  )
}

/**
 * The other posts a root and replies in its thread mentioning the user; then
 * the user and the other post in the main timeline.
 */
async function makeScene(isEncrypted = false): Promise<Scene> {
  const me = await startUser(uniqueName('jumpme'))
  const other = await startUser(uniqueName('jumpother'))
  started.push(me, other)
  const roomId = await makeSharedRoom(other, me, isEncrypted)
  const myId = me.chat.client.getUserId() ?? ''
  const rootId = (await other.chat.client.sendTextMessage(roomId, 'a question'))
    .event_id
  const replyId = (
    await other.chat.client.sendEvent(roomId, EventType.RoomMessage, {
      msgtype: MsgType.Text,
      body: `${myId} what do you think?`,
      'm.mentions': { user_ids: [myId] },
      'm.relates_to': {
        rel_type: RelationType.Thread,
        event_id: rootId,
        is_falling_back: true,
        'm.in_reply_to': { event_id: rootId }
      }
    } as RoomMessageEventContent)
  ).event_id
  await sees(me, roomId, replyId)
  const ownId = (await me.chat.client.sendTextMessage(roomId, 'my own news'))
    .event_id
  const laterId = (await other.chat.client.sendTextMessage(roomId, 'later'))
    .event_id
  await sees(me, roomId, laterId)
  return { me, other, roomId, rootId, replyId, latestIds: [ownId, laterId] }
}

const idsOf = (messages: readonly { id: string }[] | undefined): string[] =>
  (messages ?? []).map(message => message.id)

afterAll(() => {
  for (const user of started) user.chat.stop()
})

describe('the room opened at a thread reply, on a real Synapse', () => {
  it('shows the latest main messages, with nothing said to lie below', async () => {
    const { me, roomId, replyId, latestIds } = await makeScene()

    const view = await me.app.messages.fetchChatView(roomId, replyId)

    expect(idsOf(view?.messages)).toEqual(expect.arrayContaining(latestIds))
    expect(view?.hasNewerMessages).toBe(false)
    expect(await me.chat.timelines.fetchHasNewerMessages(roomId, replyId)).toBe(
      false
    )
  }, 120_000)

  it('shows them too when the user read the thread before', async () => {
    const { me, roomId, rootId, replyId, latestIds } = await makeScene()
    const thread = await me.app.threads.fetchThreadMessages(roomId, rootId)
    expect(idsOf(thread ?? [])).toContain(replyId)

    const view = await me.app.messages.fetchChatView(roomId, replyId)

    expect(idsOf(view?.messages)).toEqual(expect.arrayContaining(latestIds))
    expect(view?.hasNewerMessages).toBe(false)
    expect(await me.chat.timelines.fetchHasNewerMessages(roomId, replyId)).toBe(
      false
    )
  }, 120_000)

  it('shows a main message sent after the jump', async () => {
    const { me, other, roomId, rootId, replyId } = await makeScene()
    await me.app.threads.fetchThreadMessages(roomId, rootId)
    await me.app.messages.fetchChatView(roomId, replyId)

    const newId = (await other.chat.client.sendTextMessage(roomId, 'newest'))
      .event_id
    await sees(me, roomId, newId)
    const view = await me.app.messages.fetchChatView(roomId, replyId)

    expect(idsOf(view?.messages)).toContain(newId)
  }, 120_000)

  it('shows them in an encrypted room too, the thread read before', async () => {
    const { me, roomId, rootId, replyId, latestIds } = await makeScene(true)
    await me.app.threads.fetchThreadMessages(roomId, rootId)

    const view = await me.app.messages.fetchChatView(roomId, replyId)

    expect(idsOf(view?.messages)).toEqual(expect.arrayContaining(latestIds))
    expect(view?.hasNewerMessages).toBe(false)
  }, 180_000)
})
