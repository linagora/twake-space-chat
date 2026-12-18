import { useQuery } from '@tanstack/react-query'

import { useChatApp } from './chatAppContext'
import { ownProfileEditableQuery } from './queries'

export function useOwnProfileEdit(): { name: boolean; avatar: boolean } | null {
  const { app, accountKey } = useChatApp()
  const editable = useQuery(ownProfileEditableQuery(app, accountKey)).data
  return editable && (editable.name || editable.avatar) ? editable : null
}
