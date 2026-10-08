import { useQuery } from '@tanstack/react-query'

import { type Contact } from '@/domain/contact'

import { useChatApp } from './chatAppContext'
import { personQuery } from './queries'

/** What ToM knows of a person (name, picture, e-mail); null without ToM. */
export function usePerson(userId: string): Contact | null {
  const { app, accountKey } = useChatApp()
  return useQuery(personQuery(app, accountKey, userId)).data ?? null
}
