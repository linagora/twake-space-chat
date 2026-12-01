import { useChatApp } from '../chatAppContext'

/**
 * Whether this deployment has calls (CALLS_ENABLED, D855): every entry to a
 * call, a tile, a button or a ring, shows only then.
 */
export function useHasCalls(): boolean {
  return useChatApp().app.calls.callControls !== null
}
