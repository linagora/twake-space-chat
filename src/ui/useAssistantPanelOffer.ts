import { useQuery } from '@tanstack/react-query'
import { useLocation } from 'react-router'

import { offersAssistantPanel } from '@/domain/roomTranscript'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'
import { useIsMyAssistant } from './useMyBot'

/**
 * Whether Twake Assistant may be opened on a room: the stack of the workplace
 * is there (`app.openAssistantPanel`), the room is listed and in the clear
 * (`offersAssistantPanel`), and it is no space landing (a space has no messages), no room of the
 * user's own assistant, nor inside Twake Space, which has its own panel.
 *
 * How it works: reads the room list with TanStack Query (`select` keeps the
 * one boolean, so the caller re-renders when that changes, not with the list).
 *
 * Used by: ChatPane (the header button), useThreadMenu and useSummariseThreadItem
 * (« Summarise the thread »).
 */
export function useAssistantPanelOffer(roomId: string): boolean {
  const { app, accountKey } = useChatApp()
  const isEmbedded = useLocation().pathname.startsWith('/embed/')
  const isMyAssistantRoom = useIsMyAssistant().isRoom(roomId)
  const { data: isOffered = false } = useQuery({
    ...roomListQuery(app, accountKey),
    select: rooms => {
      const room = rooms.find(entry => entry.room.id === roomId)?.room
      return room !== undefined && offersAssistantPanel(room)
    }
  })
  return (
    app.openAssistantPanel !== null &&
    isOffered &&
    !isEmbedded &&
    !isMyAssistantRoom
  )
}

/**
 * The button of the header: null where the assistant is not offered or the
 * screen gave no handler, else its state and what a press does.
 *
 * Used by: ChatPane (for ChatPaneHeader).
 *
 * @param props - the room and the handlers ChatPane was given
 * @param firstNewId - the first unread message now; read at the press, which
 *   is when the assistant is given it
 */
export function useAssistantPanelAction(
  props: {
    roomId: string
    isAssistantOpen?: boolean | undefined
    onToggleAssistant?: ((newSinceId: string | null) => void) | undefined
  },
  firstNewId: string | null
): { isOpen: boolean; onToggle: () => void } | null {
  const { onToggleAssistant } = props
  const isOffered = useAssistantPanelOffer(props.roomId)
  if (!isOffered || !onToggleAssistant) return null
  return {
    isOpen: props.isAssistantOpen === true,
    onToggle: () => {
      onToggleAssistant(firstNewId)
    }
  }
}
