import {
  createContext,
  useContext,
  useEffect,
  type ReactElement,
  type ReactNode
} from 'react'

import { type Sdk } from '@linagora/twake-sdk'

import { type ChatApp } from '@/app/createChatApp'

import { startMediaWorker } from './mediaWorker'

interface ChatAppContextValue {
  app: ChatApp
  accountKey: string
  userId: string
  homeserverUrl?: string
  isSupervised?: boolean
  supportUrl?: string | null
  twakeMailUrl?: string | null
  twakeCalendarUrl?: string | null
  twakeTasksUrl?: string | null
  twakeDocsUrl?: string | null
  twakeDriveUrl?: string | null
  releaseNotesRoom?: string | null
  publicPagesUrl?: string | null
  assistantCreatorId?: string | null
  platform?: Sdk | null
}

const ChatAppContext = createContext<ChatAppContextValue | null>(null)

export function ChatAppProvider({
  value,
  children
}: {
  value: ChatAppContextValue
  children: ReactNode
}): ReactElement {
  const { fetchMediaAuth } = value.app.attachments
  useEffect(() => startMediaWorker(fetchMediaAuth), [fetchMediaAuth])
  return (
    <ChatAppContext.Provider value={value}>{children}</ChatAppContext.Provider>
  )
}

export function useChatApp(): ChatAppContextValue {
  const value = useContext(ChatAppContext)
  if (!value) throw new Error('useChatApp needs a ChatAppProvider')
  return value
}
