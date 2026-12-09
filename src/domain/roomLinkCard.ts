import { type RoomPreview } from './roomManagement'

export type RoomCardAction = 'open' | 'join' | 'ask' | 'asked' | 'view' | 'none'

/**
 * The one button of the card a link to a room shows (D827): it depends on
 * where the reader stands. `preview` is undefined while the summary comes,
 * null when the server cannot describe the room.
 */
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
