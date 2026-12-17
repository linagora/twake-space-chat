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

const AVATAR_SIZE = 22

export interface MessageLink {
  href: string
  roomId: string
  eventId: string
  via: readonly string[]
}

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
  if (src) return <img src={src} alt="" loading="lazy" decoding="async" />
  if (isPicture && picture === undefined) return null
  return <Icon icon={File} size={24} />
}

function previewKind(attachment: Attachment): 'voice' | Attachment['kind'] {
  return attachment.voice ? 'voice' : attachment.kind
}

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
  text: string
  onOpen: (roomId: string, eventId: string, via: readonly string[]) => void
  children: ReactNode
}

export function LinkedMessage({
  link,
  ...rest
}: LinkedMessageProps<MessageLink | null>): ReactNode {
  return link ? <LinkedMessageQuote link={link} {...rest} /> : rest.children
}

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
