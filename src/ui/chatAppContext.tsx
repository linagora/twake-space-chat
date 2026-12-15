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
  /** One per account: the first part of every query key after the feature. */
  accountKey: string
  userId: string
  /** The homeserver of this account, for what an agent must be told (D943). */
  homeserverUrl?: string
  /** A bot account of the user, read only until they take over (D943). */
  isSupervised?: boolean
  /** The help page of the deployment; absent or null: no link. */
  supportUrl?: string | null
  /** Twake Mail, for « Send an e-mail » of a profile; absent or null: none. */
  twakeMailUrl?: string | null
  /** Twake Calendar, for « Schedule a meeting »; absent or null: none. */
  twakeCalendarUrl?: string | null
  /** Twake Tasks, for « Create a task » on a message; absent or null: none. */
  twakeTasksUrl?: string | null
  /** Twake Drive (template of TWAKE_DRIVE_URL), for the cards of its shares; absent or null: none. */
  twakeDriveUrl?: string | null
  /**
   * The Release notes room of the deployment, where « Reload » of the new
   * version dialog lands; absent or null: the page just reloads.
   */
  releaseNotesRoom?: string | null
  /** The public pages of the Broadcasts (D90); absent or null: no link. */
  publicPagesUrl?: string | null
  /**
   * The creator of the platform, whose yes/no questions get buttons as those
   * of the assistant do; absent or null: only the assistant.
   */
  assistantCreatorId?: string | null
  /** The Twake platform of the user, whose bar frames Chat (D64); none: the local bar. */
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
  // The media worker gets the token of this account, and forgets it with it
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
