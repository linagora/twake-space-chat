import { type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import { ScheduledMessagesView } from './lazyPanels'

const PARAM = 'scheduled'

export function useScheduledView(roomId: string): ReactElement | null {
  const [searchParams, setSearchParams] = useSearchParams()
  if (!searchParams.has(PARAM)) return null
  return (
    <ScheduledMessagesView
      key={roomId}
      roomId={roomId}
      onBack={() => {
        setSearchParams(next => {
          next.delete(PARAM)
          return next
        })
      }}
    />
  )
}

export function useOpenScheduled(): () => void {
  const [, setSearchParams] = useSearchParams()
  return () => {
    setSearchParams(next => {
      next.set(PARAM, '1')
      return next
    })
  }
}
