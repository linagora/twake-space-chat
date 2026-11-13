import { type ReactElement } from 'react'

import { Stack } from '@linagora/twake-mui'

import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'

import { PersonAvatar } from './PersonAvatar'
import { useNearViewport } from './useNearViewport'

/**
 * The avatar of a row: initials until the row is within a screen of the
 * view, then the picture and, for a direct room, the presence. Off-screen
 * rows of a long list neither download nor ask anything.
 */
export function DeferredAvatar(
  props: Parameters<typeof PersonAvatar>[0]
): ReactElement {
  const [ref, isNear] = useNearViewport()
  return (
    <Stack ref={ref}>
      {isNear || props.isAssistant ? (
        <PersonAvatar {...props} />
      ) : (
        <NameAvatar name={props.name} size={props.size} ghost={props.isGone} />
      )}
    </Stack>
  )
}
