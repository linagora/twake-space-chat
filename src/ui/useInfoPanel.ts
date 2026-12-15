import { useEffect, useState } from 'react'
import { type SetURLSearchParams } from 'react-router'

import { type SummaryPick } from '@/domain/summaryPeriod'

import { useChatApp } from './chatAppContext'

/** What the side pane of a room shows, or that it is closed. */
export type InfoPanelView = 'closed' | 'info' | 'search' | 'pins' | 'assistant'

/** What Twake Assistant is opened on, read once when it opens. */
export interface AssistantRequest {
  /** A thread alone, by its root; null for the room. */
  threadId: string | null
  /** The first message the user had not read, if any. */
  newSinceId: string | null
  /** Only the messages of this period; `label` words its chip. */
  period: { fromTs: number; toTs: number; label: string } | null
}

/** What the address asks of the side pane (`?search=1`, `?info=1`, `?assistant=`). */
export function askedPanelOf(params: URLSearchParams): string | null {
  const thread = params.get('assistant')
  if (thread !== null) return `assistant:${thread}`
  if (params.get('search') !== null) return 'search'
  return params.get('info') !== null ? 'info' : null
}

/**
 * The side pane of the room on screen: closed, or open on its info, its
 * search, its pinned messages or Twake Assistant.
 *
 * The choice is a `useState` kept with its room id and dropped during render
 * when the room changes; an Effect turns `?search=1`, `?info=1` and
 * `?assistant=<thread>` of the address into the pane. Used by: RoomScreen.
 */
export function useInfoPanel(
  id: string,
  asked: string | null,
  setSearchParams: SetURLSearchParams
): {
  infoPanel: InfoPanelView
  /** The info of the room, its search or its pins: not the assistant. */
  isInfoOpen: boolean
  /** Any view: the pane is open. */
  isSideOpen: boolean
  assistant: AssistantRequest | null
  setInfoPanel: (panel: InfoPanelView) => void
  toggleInfo: () => void
  /** Opens or closes Twake Assistant on the room; `newSinceId` at opening. */
  toggleAssistant: (newSinceId: string | null) => void
  /** Opens Twake Assistant on a period, or replaces the one open. */
  openAssistant: (request: {
    pick: SummaryPick
    newSinceId: string | null
    period: AssistantRequest['period']
  }) => void
  /** Closes the pane, saying so when it was the assistant. */
  close: () => void
} {
  const { app } = useChatApp()
  // A room opens on its conversation: the pane waits for its button
  // or for the search of the header, which opens it on its search (D188).
  // The choice is kept with its room: another room opens on its
  // conversation from its first render, so its info never mounts on the way.
  // Leaving the room forgets it, so a room comes back on its conversation
  // too: state adjusted during render, React renders again before it
  // commits (react.dev, « Adjusting some state when a prop changes »)
  const [choice, setChoice] = useState<{
    roomId: string
    panel: InfoPanelView
    assistant: AssistantRequest | null
  } | null>(null)
  if (choice !== null && choice.roomId !== id) setChoice(null)
  const current = choice?.roomId === id ? choice : null
  const infoPanel = current?.panel ?? 'closed'
  const assistant = current?.assistant ?? null
  const setInfoPanel = (panel: InfoPanelView): void => {
    setChoice({ roomId: id, panel, assistant: null })
  }
  const isSideOpen = infoPanel !== 'closed'
  const isInfoOpen = isSideOpen && infoPanel !== 'assistant'
  // `?search=1` (the Search tile of a person) opens the info of the room on
  // its search, in place of the profile; `?info=1` (« @room » of a message)
  // opens its info, and never closes or changes one already open;
  // `?assistant=<thread>` (« Summarise the thread ») opens the assistant on
  // that thread
  useEffect(() => {
    if (asked === null) return
    const thread = asked.startsWith('assistant:') ? asked.slice(10) : null
    setChoice(previous => {
      if (thread !== null)
        return {
          roomId: id,
          panel: 'assistant',
          assistant: {
            threadId: thread === '' ? null : thread,
            newSinceId: null,
            period: null
          }
        }
      if (
        asked === 'info' &&
        previous?.roomId === id &&
        previous.panel !== 'closed'
      )
        return previous
      return { roomId: id, panel: asked as InfoPanelView, assistant: null }
    })
    setSearchParams(
      params => {
        params.delete('search')
        params.delete('info')
        params.delete('assistant')
        params.delete('user')
        return params
      },
      { replace: true }
    )
  }, [id, asked, setSearchParams])
  const trackAssistant = (isOpen: boolean, threadId: string | null): void => {
    app.tracking.trackUiAction({
      name: 'assistant_panel_toggled',
      roomId: id,
      scope: threadId === null ? 'room' : 'thread',
      isOpen,
      input: 'pointer'
    })
  }
  const close = (): void => {
    if (infoPanel === 'assistant')
      trackAssistant(false, assistant?.threadId ?? null)
    setInfoPanel('closed')
  }
  const toggleInfo = (): void => {
    app.tracking.trackUiAction({
      name: 'info_panel_toggled',
      roomId: id,
      isOpen: !isInfoOpen,
      input: 'pointer'
    })
    setInfoPanel(isInfoOpen ? 'closed' : 'info')
  }
  const toggleAssistant = (newSinceId: string | null): void => {
    if (infoPanel === 'assistant') {
      close()
      return
    }
    trackAssistant(true, null)
    setChoice({
      roomId: id,
      panel: 'assistant',
      assistant: { threadId: null, newSinceId, period: null }
    })
  }
  const openAssistant: ReturnType<typeof useInfoPanel>['openAssistant'] = ({
    pick,
    newSinceId,
    period
  }) => {
    if (infoPanel !== 'assistant') trackAssistant(true, null)
    app.tracking.trackUiAction({
      name: 'assistant_summary_period_picked',
      roomId: id,
      period: pick,
      input: 'pointer'
    })
    setChoice({
      roomId: id,
      panel: 'assistant',
      assistant: { threadId: null, newSinceId, period }
    })
  }
  return {
    infoPanel,
    isInfoOpen,
    isSideOpen,
    assistant,
    setInfoPanel,
    toggleInfo,
    toggleAssistant,
    openAssistant,
    close
  }
}
