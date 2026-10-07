import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'

import { getTwakeSpace, syncEmbedHistory } from '@/app/twakeSpace'

/**
 * Inside Twake Space, the frame never adds a history entry: Twake Space owns
 * the history and moves the frame (DECISION.md D43). Renders nothing.
 */
export function EmbedHistory(): null {
  const navigate = useNavigate()
  // The router changes `navigate` with every location: the sync stays
  const navigateRef = useRef(navigate)
  useEffect(() => {
    navigateRef.current = navigate
  })
  useEffect(() => {
    const space = getTwakeSpace()
    if (space === null) return undefined
    return syncEmbedHistory(space, (to, options) =>
      navigateRef.current(to, options)
    )
  }, [])
  return null
}
