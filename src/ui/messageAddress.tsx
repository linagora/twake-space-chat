import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactElement,
  type ReactNode
} from 'react'
import { useNavigate, useSearchParams } from 'react-router'

interface MessageAddress {
  openRoom: (
    roomId: string,
    eventId: string | null,
    via: readonly string[]
  ) => void
  showMessage: (messageId: string) => void
}

const MessageAddressContext = createContext<MessageAddress>({
  openRoom: () => undefined,
  showMessage: () => undefined
})

// A bubble that reads the router renders again at each change of the address:
// it goes through these two functions, which never change.
export function MessageAddressProvider({
  children
}: {
  children: ReactNode
}): ReactElement {
  const navigate = useNavigate()
  const [, setSearchParams] = useSearchParams()
  const latest = useRef({ navigate, setSearchParams })
  useLayoutEffect(() => {
    latest.current = { navigate, setSearchParams }
  })
  const address = useMemo<MessageAddress>(
    () => ({
      openRoom: (roomId, eventId, via) => {
        const query = new URLSearchParams([
          ...(eventId ? [['event', eventId]] : []),
          ...via.map(server => ['via', server])
        ]).toString()
        void latest.current.navigate(
          `/rooms/${encodeURIComponent(roomId)}` + (query ? `?${query}` : '')
        )
      },
      showMessage: messageId => {
        latest.current.setSearchParams(params => {
          params.set('event', messageId)
          return params
        })
      }
    }),
    []
  )
  return (
    <MessageAddressContext.Provider value={address}>
      {children}
    </MessageAddressContext.Provider>
  )
}

export function useMessageAddress(): MessageAddress {
  return useContext(MessageAddressContext)
}
