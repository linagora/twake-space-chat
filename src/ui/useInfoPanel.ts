import { useEffect, useState } from 'react'
import { type SetURLSearchParams } from 'react-router'

import { type SummaryPick } from '@/domain/summaryPeriod'

import { useChatApp } from './chatAppContext'

export type InfoPanelView = 'closed' | 'info' | 'search' | 'pins' | 'assistant'

export interface AssistantRequest {
  threadId: string | null
  newSinceId: string | null
  period: { fromTs: number; toTs: number; label: string } | null
}

export function askedPanelOf(params: URLSearchParams): string | null {
  const thread = params.get('assistant')
  if (thread !== null) return `assistant:${thread}`
  if (params.get('search') !== null) return 'search'
  return params.get('info') !== null ? 'info' : null
}

export function useInfoPanel(
  id: string,
  asked: string | null,
  setSearchParams: SetURLSearchParams
): {
  infoPanel: InfoPanelView
  isInfoOpen: boolean
  isSideOpen: boolean
  assistant: AssistantRequest | null
  setInfoPanel: (panel: InfoPanelView) => void
  toggleInfo: () => void
  toggleAssistant: (newSinceId: string | null) => void
  openAssistant: (request: {
    pick: SummaryPick
    newSinceId: string | null
    period: AssistantRequest['period']
  }) => void
  close: () => void
} {
  const { app } = useChatApp()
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
