import { useQuery } from '@tanstack/react-query'
import { useLocation } from 'react-router'

import { offersAssistantPanel } from '@/domain/roomTranscript'
import {
  summaryBounds,
  summaryPickOf,
  type SummaryPick
} from '@/domain/summaryPeriod'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'
import { summaryLabel } from './summaryLabel'
import { useI18n } from './useI18n'
import { type AssistantRequest } from './useInfoPanel'
import { useIsMyAssistant } from './useMyBot'
import { type SummarizeAction } from './useSummarize'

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

export type OpenAssistant = (request: {
  pick: SummaryPick
  newSinceId: string | null
  period: AssistantRequest['period']
}) => void

export interface AssistantPanel {
  isOpen: boolean
  onToggle: () => void
  summarize: SummarizeAction | null
}

export function useAssistantPanelAction(
  props: {
    roomId: string
    isAssistantOpen?: boolean | undefined
    onToggleAssistant?: ((newSinceId: string | null) => void) | undefined
    onOpenAssistant?: OpenAssistant | undefined
  },
  firstNewId: string | null
): AssistantPanel | null {
  const { onToggleAssistant, onOpenAssistant } = props
  const { t, lang } = useI18n()
  const isOffered = useAssistantPanelOffer(props.roomId)
  if (!isOffered || !onToggleAssistant) return null
  return {
    isOpen: props.isAssistantOpen === true,
    onToggle: () => {
      onToggleAssistant(firstNewId)
    },
    summarize: onOpenAssistant
      ? {
          onPick: pick => {
            const request = { pick: summaryPickOf(pick) }
            if (pick === 'unread')
              onOpenAssistant({
                ...request,
                newSinceId: firstNewId,
                period: null
              })
            else
              onOpenAssistant({
                ...request,
                newSinceId: null,
                period: {
                  ...summaryBounds(pick, Date.now()),
                  label: summaryLabel(pick, t, lang)
                }
              })
          }
        }
      : null
  }
}
