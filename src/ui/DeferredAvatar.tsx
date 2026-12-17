import { type ReactElement } from 'react'

import { Stack } from '@linagora/twake-mui'

import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'

import { PersonAvatar } from './PersonAvatar'
import { useNearViewport } from './useNearViewport'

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
