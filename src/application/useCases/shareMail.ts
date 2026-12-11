import { type InputMethod } from '@/application/analytics/events'
import { type Analytics } from '@/application/ports/Analytics'
import { type SendMessageError } from '@/application/ports/ChatRepository'
import { type Directory } from '@/application/ports/Directory'
import { type MessageSender } from '@/application/ports/MessageSender'
import { type Contact } from '@/domain/contact'
import { mailShareText, type MailShare } from '@/domain/mailShare'
import { messageLink } from '@/domain/permalink'

import {
  type StartDirectChat,
  type StartDirectChatError
} from './roomManagement'

/** Where the e-mail goes: a room of the user, or the direct chat with a person. */
export type MailShareTarget = { roomId: string } | { userId: string }

export type ShareMailError = StartDirectChatError | SendMessageError

/** What Twake Mail is given back: the room, the message and its link in Chat. */
export type ShareMailResult =
  | { ok: true; roomId: string; eventId: string; url: string }
  | { ok: false; error: ShareMailError }

export type ShareMail = (request: {
  share: MailShare
  target: MailShareTarget
  comment: string
  /** The origin of Chat, for the permalink. */
  origin: string
  input: InputMethod
}) => Promise<ShareMailResult>

/**
 * Posts an e-mail of Twake Mail in a room (the direct chat with a person is
 * made first when there is none): one message, the comment then the quote.
 * Tracks the share with its room, never the e-mail.
 */
export function makeShareMail({
  messageSender,
  startDirectChat,
  analytics
}: {
  messageSender: Pick<MessageSender, 'saveMessage'>
  startDirectChat: StartDirectChat
  analytics: Analytics
}): ShareMail {
  const failed = (error: ShareMailError): ShareMailResult => {
    analytics.track({ name: 'mail_share_failed', errorCode: error })
    return { ok: false, error }
  }
  return async ({ share, target, comment, origin, input }) => {
    const room =
      'roomId' in target
        ? { ok: true as const, roomId: target.roomId }
        : await startDirectChat(target.userId, input)
    if (!room.ok) return failed(room.error)
    const sent = await messageSender.saveMessage(
      room.roomId,
      mailShareText(share, comment)
    )
    if (!sent.ok) return failed(sent.error)
    analytics.track({
      name: 'mail_shared',
      roomId: room.roomId,
      hasComment: comment.trim() !== '',
      input
    })
    return {
      ok: true,
      roomId: room.roomId,
      eventId: sent.eventId,
      url: messageLink(origin, room.roomId, sent.eventId)
    }
  }
}

/**
 * The person of Chat whose e-mail is the one of the sender, or null: ToM
 * matches loosely, so only an e-mail equal to it (whatever its case) counts;
 * null too when ToM does not answer, and the screen lists the rooms alone.
 */
export function makeFindMailSender({
  directory
}: {
  directory: Pick<Directory, 'fetchContacts'>
}): (email: string) => Promise<Contact | null> {
  return async email => {
    const wanted = email.toLowerCase()
    try {
      const found = await directory.fetchContacts(email)
      return (
        found.find(person =>
          person.emails.some(each => each.toLowerCase() === wanted)
        ) ?? null
      )
    } catch {
      return null
    }
  }
}
