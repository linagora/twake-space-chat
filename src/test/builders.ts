import { type ForumPost } from '@/domain/forum'
import { type Message } from '@/domain/message'
import { type Room } from '@/domain/room'
import { type ThreadSummary } from '@/domain/thread'

/** A message of a stranger, sent; a spec overrides what it looks at. */
export const aMessage = (overrides: Partial<Message> = {}): Message => ({
  id: '$1',
  senderId: '@a:t',
  senderName: 'A',
  senderAvatarUrl: null,
  isFromBot: false,
  text: 'hi',
  html: null,
  undecryptable: null,
  notice: null,
  attachment: null,
  sentAt: 1,
  isOwn: false,
  isReadByOthers: false,
  thread: null,
  replyTo: null,
  isEdited: false,
  reactions: [],
  sendStatus: 'sent',
  ...overrides
})

export const aRoom = (overrides: Partial<Room> = {}): Room => ({
  id: '!room:twake.app',
  name: 'General',
  kind: 'discussion',
  isSpace: false,
  postPowerLevel: 0,
  parentSpaceIds: [],
  ...overrides
})

/** A thread with one reply by a stranger, which the user follows. */
export const aThread = (
  overrides: Partial<ThreadSummary> = {}
): ThreadSummary => ({
  threadId: '$root',
  title: '$root',
  replyCount: 1,
  lastReply: { senderId: '@a:t', senderName: 'A', text: 'hi', sentAt: 1 },
  repliers: [{ userId: '@a:t', name: 'A', avatarUrl: null }],
  unread: { unreadCount: 0, mentionCount: 0 },
  isParticipating: true,
  ...overrides
})

/** A post of a forum room with no vote and no reply; a spec overrides what it looks at. */
export const aForumPost = (overrides: Partial<ForumPost> = {}): ForumPost => ({
  id: '$post',
  title: 'A post',
  kind: 'bug',
  body: '',
  authorId: '@a:t',
  authorName: 'A',
  createdAt: 1,
  votes: 0,
  voted: false,
  replyCount: 0,
  lastActivityAt: 1,
  status: null,
  ...overrides
})
