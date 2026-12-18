import { createContext, useContext } from 'react'

import { type SessionApi } from './session'

export const SessionContext = createContext<SessionApi | null>(null)

export function useAccountCount(): number {
  const state = useContext(SessionContext)?.state
  return state?.status === 'ready' ? state.accounts.length : 1
}
