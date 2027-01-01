import { type ComponentType } from 'react'

export interface AdoptedRoomsProps {
  drawn: DrawnRooms
  selectedId: string | null
}

/** The rows the starting screen drew, for the live list to take over. */
export interface DrawnRooms {
  userId: string
  view: string
  roomIds: readonly string[]
  element: HTMLElement
  // Comes with the chunk of the starting screen
  Rows: ComponentType<AdoptedRoomsProps>
}

export const drawnRooms: { current: DrawnRooms | null } = { current: null }
