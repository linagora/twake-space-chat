import { useChatApp } from '../chatAppContext'

export function useHasCalls(): boolean {
  return useChatApp().app.calls.callControls !== null
}
