import { type AttachmentKind } from './attachment'

/**
 * What the last message of a room is, for the line under its name: a text,
 * a file, a voice message or a poll (D54), a message this device cannot
 * read (yet), or one deleted.
 */
export type RoomPreviewKind =
  'text' | AttachmentKind | 'voice' | 'poll' | 'encrypted' | 'deleted'

/** The last message of a room, as the room list shows it. */
export interface RoomPreview {
  kind: RoomPreviewKind
  /** `/me`: the text is an action of the sender. Absent for any other. */
  isEmote?: true
  /** Opens the thread of a call (D105): its time is drawn by the reader. */
  isCallThreadRoot?: true
  /**
   * The text, or the caption of a file, or the name of a file without one
   * (`isFileName`); empty when there is none.
   */
  text: string
  /** `text` is the name of a file: drawn literally, never as Markdown. */
  isFileName?: true
  senderId?: string
  senderName: string
  /** `mxc://` picture of the sender; absent when none. */
  senderAvatarUrl?: string | null
  isOwn: boolean
  /** Epoch milliseconds. */
  sentAt: number
  /**
   * Of a message of the user: on the server, then read by someone else.
   * Null for the messages of others, and while sending or failed.
   */
  tick: 'sent' | 'read' | null
}

/**
 * Someone reacted to a message of the user after the last message of the
 * room: the list says so in place of that message (Figma « Reaction »).
 */
export interface RoomReaction {
  key: string
  senderId?: string
  senderName: string
  /** Epoch milliseconds. */
  sentAt: number
}

/** Longer than two lines of the list: the rest is never shown. */
const PREVIEW_MAX_LENGTH = 200

/**
 * The text cut short, its lines kept (the list shows the first ones, as the
 * conversation does), the spaces of each line and the blank lines folded: a
 * long message stays out of the list.
 */
export function toPreviewText(text: string): string {
  const line = text
    .split('\n')
    .map(row => row.replace(/\s+/g, ' ').trim())
    .filter(row => row !== '')
    .join('\n')
    .slice(0, PREVIEW_MAX_LENGTH)
  // Never half an emoji
  return line.replace(/[\uD800-\uDBFF]$/, '')
}
