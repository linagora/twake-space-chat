import { useQuery } from '@tanstack/react-query'

import { useChatApp } from './chatAppContext'
import { chatKeys } from './queries'

/**
 * Whether animated images play by themselves: the choice of the user, kept in
 * their account data, else not when the system asks for reduced motion.
 */
export function useAutoplay(): boolean {
  const { app, accountKey } = useChatApp()
  const { data } = useQuery({
    queryKey: chatKeys.autoplay(accountKey),
    queryFn: () => app.notifications.fetchAutoplay()
  })
  if (typeof data === 'boolean') return data
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
