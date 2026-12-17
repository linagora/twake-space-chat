import { useMutation } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import { ContactTiles, type ContactTile } from './PersonCard'
import { type BotKind } from './PersonHero'
import { useHasCalls } from './calls/useHasCalls'
import { useChatApp } from './chatAppContext'

const DIRECT_QUERY = {
  message: '',
  video: '?call=start',
  search: '?search=1'
} as const satisfies Record<ContactTile, string>

export function ProfileTiles({
  userId,
  isDirect,
  botKind,
  onFailed
}: {
  userId: string
  isDirect: boolean
  botKind: BotKind
  onFailed: (error: string | undefined) => void
}): ReactElement {
  const hasMessage = !isDirect && botKind !== 'bot'
  const hasCalls = useHasCalls()
  const { app } = useChatApp()
  const navigate = useNavigate()
  const [, setSearchParams] = useSearchParams()
  const openDirect = useMutation({
    mutationFn: (_tile: ContactTile) =>
      app.rooms.startDirectChat(userId, 'pointer'),
    onSuccess: (result, tile) => {
      if (result.ok) {
        void navigate(
          `/rooms/${encodeURIComponent(result.roomId)}${DIRECT_QUERY[tile]}`
        )
      } else onFailed(result.error)
    }
  })
  const open = (tile: ContactTile, key: string, value: string): void => {
    if (!isDirect) {
      openDirect.mutate(tile)
      return
    }
    setSearchParams(
      params => {
        params.set(key, value)
        return params
      },
      { replace: true }
    )
  }
  return (
    <ContactTiles
      idPrefix="profile"
      pendingTile={openDirect.isPending ? openDirect.variables : undefined}
      onMessage={
        hasMessage
          ? () => {
              openDirect.mutate('message')
            }
          : undefined
      }
      onVideo={
        botKind === 'person' && hasCalls
          ? () => {
              open('video', 'call', 'start')
            }
          : undefined
      }
      onSearch={() => {
        open('search', 'search', '1')
      }}
    />
  )
}
