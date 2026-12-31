import { useLayoutEffect, useRef, type ReactElement } from 'react'
import { useNavigate } from 'react-router'

import { type LastRooms } from '@/domain/lastRooms'

import {
  drawnRooms,
  type AdoptedRoomsProps,
  type DrawnRooms
} from './drawnRooms'

const drawnRows = (element: HTMLElement): HTMLElement[] => [
  ...element.querySelectorAll<HTMLElement>('[data-testid="last-room-row"]')
]

export function noteDrawnRooms(
  userId: string,
  drawn: LastRooms,
  element: HTMLElement
): void {
  drawnRooms.current = {
    userId,
    view: drawn.view,
    roomIds: drawn.sections
      .filter(section => section.isOpen !== false)
      .flatMap(section => section.rooms.map(room => room.id)),
    element,
    Rows: AdoptedRooms
  }
}

function selectDrawnRoom(
  { element, roomIds }: DrawnRooms,
  selectedId: string | null
): void {
  drawnRows(element).forEach((row, index) => {
    const isSelected = roomIds[index] === selectedId
    row.classList.toggle('Mui-selected', isSelected)
    if (isSelected) row.setAttribute('aria-current', 'page')
    else row.removeAttribute('aria-current')
  })
}

// The rows of the starting screen, moved rather than drawn again: a second draw
// takes about 100 ms from the start of the session (docs/performance.md).
function AdoptedRooms({ drawn, selectedId }: AdoptedRoomsProps): ReactElement {
  const host = useRef<HTMLDivElement>(null)
  const navigate = useNavigate()
  useLayoutEffect(() => {
    const { element, roomIds } = drawn
    const open = (event: Event): void => {
      if (
        event instanceof KeyboardEvent &&
        event.key !== 'Enter' &&
        event.key !== ' '
      )
        return
      const index = drawnRows(element).findIndex(row =>
        row.contains(event.target as Node)
      )
      const roomId = roomIds[index]
      if (roomId === undefined) return
      event.preventDefault()
      void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    }
    host.current?.append(element)
    element.addEventListener('click', open)
    element.addEventListener('keydown', open)
    return () => {
      element.removeEventListener('click', open)
      element.removeEventListener('keydown', open)
      drawnRooms.current = null
    }
  }, [drawn, navigate])
  useLayoutEffect(() => {
    selectDrawnRoom(drawn, selectedId)
    drawn.element
      .querySelector('[aria-current="page"]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [drawn, selectedId])
  return <div ref={host} />
}
