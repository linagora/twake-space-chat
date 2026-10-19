import { type Attachment } from './attachment'
import { type Message } from './message'
import { findWebLinks, toHref } from './webLinks'

/** The web links of a text, as the timeline draws them. */
export function extractLinks(text: string): string[] {
  return findWebLinks(text).map(({ url }) => toHref(url))
}

export interface SharedItem {
  messageId: string
  attachment: Attachment
  senderName: string
  sentAt: number
}

export interface SharedLink {
  messageId: string
  url: string
  senderName: string
  sentAt: number
}

/** The three tabs of the info panel. Newest first. */
export interface SharedContent {
  media: SharedItem[]
  links: SharedLink[]
  files: SharedItem[]
}

/**
 * Media (images, videos), links and files among the messages. In an encrypted
 * room only the client can tell, so this reads the messages it holds: the
 * tabs grow as the history is loaded.
 */
export function computeSharedContent(
  messages: readonly Message[]
): SharedContent {
  const content: SharedContent = { media: [], links: [], files: [] }
  for (const message of [...messages].reverse()) {
    const { id: messageId, senderName, sentAt, attachment } = message
    if (attachment) {
      const item = { messageId, attachment, senderName, sentAt }
      const isMedia = attachment.kind === 'image' || attachment.kind === 'video'
      ;(isMedia ? content.media : content.files).push(item)
    }
    for (const url of new Set(extractLinks(message.text))) {
      content.links.push({ messageId, url, senderName, sentAt })
    }
  }
  return content
}
