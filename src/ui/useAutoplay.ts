import { useQuery } from '@tanstack/react-query'

import { prefersReducedMotion } from '@/ds/motion'

import { useChatApp } from './chatAppContext'
import { autoplayQuery } from './queries'

export function useAutoplay(): boolean {
  const { app, accountKey } = useChatApp()
  const { data } = useQuery(autoplayQuery(app, accountKey))
  if (typeof data === 'boolean') return data
  return !prefersReducedMotion()
}
