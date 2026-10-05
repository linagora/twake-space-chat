import { type Message } from './message'

export type AttachmentKind = 'image' | 'video' | 'audio' | 'file'

export interface Attachment {
  kind: AttachmentKind
  name: string
  mimeType: string
  /** Bytes; null when the sender did not say. */
  size: number | null
  /** The file is encrypted on the server, as in an encrypted room. */
  isEncrypted: boolean
  /** Of an image or a video, in pixels, when the sender said. */
  dimensions: { width: number; height: number } | null
}

/** Larger images show as a file to download, not inline. */
export const MAX_PREVIEW_BYTES = 20 * 1024 * 1024

/** An image shown in the timeline, not as a file to download. */
export function isPreviewable(attachment: Attachment): boolean {
  return (
    attachment.kind === 'image' &&
    (attachment.size === null || attachment.size <= MAX_PREVIEW_BYTES)
  )
}

/**
 * The size an image takes in the timeline: its own, shrunk to fit the box,
 * never enlarged. A square box when the sender gave no dimensions.
 */
export function fitPreview(
  dimensions: Attachment['dimensions'],
  maxSide: number
): { width: number; height: number } {
  if (!dimensions || dimensions.width <= 0 || dimensions.height <= 0) {
    return { width: maxSide, height: maxSide }
  }
  const scale = Math.min(
    1,
    maxSide / dimensions.width,
    maxSide / dimensions.height
  )
  return {
    width: Math.round(dimensions.width * scale),
    height: Math.round(dimensions.height * scale)
  }
}

/** What the user picks to send. */
export interface AttachmentUpload {
  name: string
  mimeType: string
  data: Uint8Array
  /** Of an image, so that every client reserves its place before loading it. */
  dimensions?: { width: number; height: number } | null
}

export function computeAttachmentKind(mimeType: string): AttachmentKind {
  if (mimeType.startsWith('image/')) return 'image'
  if (mimeType.startsWith('video/')) return 'video'
  if (mimeType.startsWith('audio/')) return 'audio'
  return 'file'
}

const LINK_PATTERN = /https?:\/\/[^\s<>"')\]]+/gi
const TRAILING_PUNCTUATION = /[.,;:!?]+$/

/** The web links of a text, without the punctuation that ends a sentence. */
export function extractLinks(text: string): string[] {
  return (text.match(LINK_PATTERN) ?? []).map(link =>
    link.replace(TRAILING_PUNCTUATION, '')
  )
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
