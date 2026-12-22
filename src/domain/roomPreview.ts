import { type AttachmentKind } from './attachment'

export type RoomPreviewKind =
  'text' | AttachmentKind | 'voice' | 'poll' | 'encrypted' | 'deleted'

export interface RoomPreview {
  kind: RoomPreviewKind
  isEmote?: true
  isCallThreadRoot?: true
  text: string
  isFileName?: true
  senderId?: string
  senderName: string
  senderAvatarUrl?: string | null
  isOwn: boolean
  sentAt: number
  tick: 'sent' | 'read' | null
}

export interface RoomReaction {
  key: string
  senderId?: string
  senderName: string
  sentAt: number
}

const PREVIEW_MAX_LENGTH = 200

export function toPreviewText(text: string): string {
  const line = text
    .split('\n')
    .map(row => row.replace(/\s+/g, ' ').trim())
    .filter(row => row !== '')
    .join('\n')
    .slice(0, PREVIEW_MAX_LENGTH)
  return line.replace(/[\uD800-\uDBFF]$/, '')
}
