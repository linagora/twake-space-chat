import { type RoomPreview } from './roomManagement'

export type RoomCardAction = 'open' | 'join' | 'ask' | 'asked' | 'view' | 'none'

export function roomCardAction({
  inList,
  preview,
  isEncrypted,
  justAsked
}: {
  inList: boolean
  preview: RoomPreview | null | undefined
  isEncrypted: boolean
  justAsked: boolean
}): RoomCardAction {
  if (inList) return 'open'
  if (isEncrypted) return 'view'
  if (!preview) return 'none'
  if (preview.isJoined) return 'open'
  if (preview.hasAsked || justAsked) return 'asked'
  return preview.access === 'approval' ? 'ask' : 'join'
}
