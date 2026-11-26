import { createContext, useContext } from 'react'

import { type SessionApi } from './session'

/**
 * The session of the accounts, given by SessionProvider (session.tsx). Apart
 * from it so that a screen can read it without loading the whole session
 * (its shared worker, its sign-in), as a spec of PageViews does.
 */
export const SessionContext = createContext<SessionApi | null>(null)

/**
 * How many accounts are signed in on this browser: 1 outside a
 * SessionProvider (a spec), or before the session is ready.
 *
 * Used by: useSettingsSnapshot.
 */
export function useAccountCount(): number {
  const state = useContext(SessionContext)?.state
  return state?.status === 'ready' ? state.accounts.length : 1
}
