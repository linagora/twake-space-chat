export type SavedPosition = PlacedMessage | 'bottom'

export interface PlacedMessage {
  messageId: string
  offset: number
}

const positions = new Map<string, SavedPosition>()

export function savePosition(roomId: string, position: SavedPosition): void {
  positions.set(roomId, position)
}

export function savedPosition(roomId: string): SavedPosition | undefined {
  return positions.get(roomId)
}

export type Opening =
  | { kind: 'event' }
  | { kind: 'anchor'; messageId: string; offset: number }
  | { kind: 'unread'; messageId: string }
  | { kind: 'bottom' }

export function chooseOpening({
  focusEventId,
  saved,
  firstUnreadId,
  isLoaded
}: {
  focusEventId: string | null
  saved: SavedPosition | undefined
  firstUnreadId: string | null
  isLoaded: (messageId: string) => boolean
}): Opening {
  if (focusEventId) return { kind: 'event' }
  if (saved && saved !== 'bottom' && isLoaded(saved.messageId))
    return { kind: 'anchor', ...saved }
  if (firstUnreadId && isLoaded(firstUnreadId)) {
    return { kind: 'unread', messageId: firstUnreadId }
  }
  return { kind: 'bottom' }
}

const messageElementId = (messageId: string): string => `message-${messageId}`

export function readPosition(scroller: HTMLElement): SavedPosition | null {
  const top = scroller.getBoundingClientRect().top
  for (const element of scroller.querySelectorAll<HTMLElement>(
    '[data-message]'
  )) {
    const rect = element.getBoundingClientRect()
    if (rect.bottom > top && element.id.startsWith('message-')) {
      return {
        messageId: element.id.slice('message-'.length),
        offset: rect.top - top
      }
    }
  }
  return null
}

export function placeMessage(
  scroller: HTMLElement,
  messageId: string,
  offset: number
): boolean {
  const target = document.getElementById(messageElementId(messageId))
  if (!target) return false
  const delta =
    target.getBoundingClientRect().top -
    scroller.getBoundingClientRect().top -
    offset
  if (delta !== 0) scroller.scrollTop += delta
  return true
}

export function unreadOffset(
  scroller: HTMLElement,
  messageId: string
): number | null {
  const top = scroller.getBoundingClientRect().top
  const target = document.getElementById(messageElementId(messageId))
  if (!target || target.getBoundingClientRect().top >= top) return null
  const divider = target.previousElementSibling
  return divider?.getAttribute('role') === 'separator'
    ? target.getBoundingClientRect().top - divider.getBoundingClientRect().top
    : 0
}
