import { useQuery } from '@tanstack/react-query'
import { type ReactElement, type ReactNode } from 'react'

import { File, Icon } from '@linagora/twake-icons'

import { isGif, type Attachment } from '@/domain/attachment'
import { type LinkedMessage as Linked } from '@/domain/message'
import { type ParsedPermalink } from '@/domain/permalink'
import { toPlainText } from '@/ds/InlineMarkdown/parseInlineMarkdown'
import { LinkedMessageCard } from '@/ds/LinkedMessageCard/LinkedMessageCard'

import { PersonAvatar } from './PersonAvatar'
import { useChatApp } from './chatAppContext'
import { formatDay } from './format'
import { chatKeys } from './queries'
import { useSmallPreview, useVideoPoster } from './useAttachmentPreview'
import { useI18n } from './useI18n'

/** The face of the sender on the card. */
const AVATAR_SIZE = 22

/** A link of a text that points at a message, as written in the text. */
export interface MessageLink {
  href: string
  roomId: string
  eventId: string
  /** The servers to join through, named by the link. */
  via: readonly string[]
}

/**
 * The first link of a message that points at a message (a link of Twake
 * Chat with `?event=`, or of matrix.to with an event); null when it has
 * none: a link to a room alone gets no card.
 *
 * Used by: MessageItem, once per bubble, on the links it already extracted.
 *
 * @param parseLink - the reader of links of MessageItem (it knows the rooms
 * of the list by their alias)
 */
export function findMessageLink(
  hrefs: readonly string[],
  parseLink: (href: string) => ParsedPermalink | null
): MessageLink | null {
  for (const href of hrefs) {
    const link = parseLink(href)
    if (link?.kind === 'room' && link.eventId) {
      return { href, roomId: link.roomId, eventId: link.eventId, via: link.via }
    }
  }
  return null
}

/**
 * The square of the file of the linked message: its picture, the still of
 * its video, else a file icon. A GIF gets the icon: its room may have the
 * GIFs off (D146), which this bubble cannot tell, and a GIF is never
 * downloaded for 56 px.
 *
 * How it works: the queries of the attachments of MessageItem
 * (`useSmallPreview`, `useVideoPoster`), keyed by the room and the id of the
 * linked message: the picture is shared with its own bubble when loaded.
 */
function LinkedThumbnail({
  roomId,
  eventId,
  attachment
}: {
  roomId: string
  eventId: string
  attachment: Attachment
}): ReactElement | null {
  const isPicture = attachment.kind === 'image' && !isGif(attachment)
  const picture = useSmallPreview(
    roomId,
    eventId,
    isPicture ? attachment : null
  )
  const poster = useVideoPoster(roomId, eventId, attachment)
  const src = picture ?? poster
  // Decorative: the card says whose message it is
  if (src) return <img src={src} alt="" loading="lazy" decoding="async" />
  // The picture is coming: the grey square waits, no icon flashes before it
  if (isPicture && picture === undefined) return null
  return <Icon icon={File} size={24} />
}

/**
 * The word of the room list for a file with no text (`rooms.preview.<kind>`):
 * a voice message is `voice`, any other file its kind. The same choice as
 * the last message of a row (`readMessages.ts`, in the adapter, which the
 * UI may not import).
 */
function previewKind(attachment: Attachment): 'voice' | Attachment['kind'] {
  return attachment.voice ? 'voice' : attachment.kind
}

/**
 * The card of a linked message that was read. A file with no text says the
 * word of the room list (« Photo », « Voice message »…), never an empty line.
 */
function LinkedMessageView({
  linked,
  isBelowText,
  onOpen
}: {
  linked: Linked
  isBelowText: boolean
  onOpen: () => void
}): ReactElement {
  const { t, lang } = useI18n()
  return (
    <LinkedMessageCard
      label={t('chat.linkedMessage.open', {
        name: linked.senderName,
        room: linked.roomName
      })}
      avatar={
        <PersonAvatar
          name={linked.senderName}
          mxcUrl={linked.senderAvatarUrl}
          size={AVATAR_SIZE}
          inButton
        />
      }
      senderName={linked.senderName}
      roomName={linked.roomName}
      // « Yesterday », « Friday 14 March », the year when it is not this one
      date={formatDay(linked.sentAt, Date.now(), lang)}
      text={
        linked.isDeleted
          ? t('chat.notice.deleted')
          : toPlainText(linked.text) ||
            (linked.attachment
              ? t(`rooms.preview.${previewKind(linked.attachment)}`)
              : '')
      }
      isDeleted={linked.isDeleted}
      thumbnail={
        linked.attachment ? (
          <LinkedThumbnail
            roomId={linked.roomId}
            eventId={linked.eventId}
            attachment={linked.attachment}
          />
        ) : undefined
      }
      isBelowText={isBelowText}
      onOpen={onOpen}
    />
  )
}

interface LinkedMessageProps<Link> {
  link: Link
  /** The text of the message, to tell a link alone. */
  text: string
  /** Goes to the linked message, as a click on the link does. */
  onOpen: (roomId: string, eventId: string, via: readonly string[]) => void
  /** The text as the bubble draws it. */
  children: ReactNode
}

/**
 * The text of a message and, when it links a message, the quote card of the
 * linked message under it; the card alone when the text is only the link.
 * Without such a link, while the message is asked, or when the reader cannot
 * read it, the text stays as it is, link included, and there is no card.
 *
 * How it works: without a link it returns its children and runs no hook, so
 * the bubbles of every other message pay nothing; with one it mounts the
 * component that asks for the message.
 *
 * Used by: MessageItem.
 */
export function LinkedMessage({
  link,
  ...rest
}: LinkedMessageProps<MessageLink | null>): ReactNode {
  return link ? <LinkedMessageQuote link={link} {...rest} /> : rest.children
}

/**
 * The asked half of `LinkedMessage`: a TanStack Query keyed by the account,
 * the room and the event, asked once per page (`staleTime: Infinity`, as
 * `LinkPreview`) and shared by every bubble that links the same message.
 */
function LinkedMessageQuote({
  link,
  text,
  onOpen,
  children
}: LinkedMessageProps<MessageLink>): ReactNode {
  const { app, accountKey } = useChatApp()
  const { data: linked } = useQuery({
    queryKey: chatKeys.linkedMessage(accountKey, link.roomId, link.eventId),
    staleTime: Infinity,
    queryFn: () => app.messages.fetchLinkedMessage(link.roomId, link.eventId)
  })
  if (!linked) return children
  const isAlone = text.trim() === link.href
  return (
    <>
      {isAlone ? null : children}
      <LinkedMessageView
        linked={linked}
        isBelowText={!isAlone}
        onOpen={() => {
          onOpen(link.roomId, link.eventId, link.via)
        }}
      />
    </>
  )
}
