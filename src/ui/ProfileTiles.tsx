import { useMutation } from '@tanstack/react-query'
import { type ReactElement } from 'react'
import { useNavigate, useSearchParams } from 'react-router'

import { ContactTiles, type ContactTile } from './PersonCard'
import { type BotKind } from './PersonHero'
import { useHasCalls } from './calls/useHasCalls'
import { useChatApp } from './chatAppContext'

/** Where Message, Video and Search land in the direct conversation. */
const DIRECT_QUERY = {
  message: '',
  video: '?call=start',
  search: '?search=1'
} as const satisfies Record<ContactTile, string>

/**
 * The tiles of a person: those of the info of a direct room, everywhere
 * (D188, D355), without More (« Add to contacts » is in the card).
 *
 * How it works: Message, Video and Search open the direct conversation with
 * the person through a TanStack mutation, then navigate: Video to the screen
 * before the call (`?call=start`), Search to the search of its info
 * (`?search=1`). In a direct room, Video and Search set those parameters on
 * the room already open. No Message in a direct room, where the user already
 * writes to that person (D197), nor to a bot other than the user's own
 * assistant; no Video with any bot.
 *
 * Used by: ProfilePanel.
 */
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
  // In a direct room the call and the search are those of this room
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
