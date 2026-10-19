import { useQuery } from '@tanstack/react-query'

import { useChatApp } from './chatAppContext'
import { ownProfileEditableQuery } from './queries'

/**
 * What the user may change of their own profile; null when the server forbids
 * both (or there is no way to ask): « Edit » then goes to the common settings.
 */
export function useOwnProfileEdit(): { name: boolean; avatar: boolean } | null {
  const { app, accountKey } = useChatApp()
  const editable = useQuery(ownProfileEditableQuery(app, accountKey)).data
  return editable && (editable.name || editable.avatar) ? editable : null
}
