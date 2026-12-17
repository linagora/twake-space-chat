import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'

import { getTwakeSpace, syncEmbedHistory } from '@/app/twakeSpace'

export function EmbedHistory(): null {
  const navigate = useNavigate()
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
