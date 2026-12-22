import { type ReactElement, type ReactNode } from 'react'

import { type RoomInfo } from '@/domain/message'
import { StatusLine } from '@/ds/StatusLine/StatusLine'

import { type Translate } from './useI18n'
import { useBusyText } from './useStatus'

interface SubtitleProps {
  isDirect: boolean
  peerId: string | null
  peerStatus: string | null
  peerPresence: string | null
  typingLabel: string | null
  isReadByBotOwner: boolean
}

export function subtitleOf(
  props: SubtitleProps,
  info: RoomInfo,
  t: Translate
): ReactNode {
  const base = props.isDirect ? (
    <DirectSubtitle {...props} />
  ) : (
    (props.typingLabel ?? t('info.members', { smart_count: info.memberCount }))
  )
  if (!props.isReadByBotOwner) return base
  return (
    <>
      {base} · <span>{t('chat.ownerCanRead')}</span>
    </>
  )
}

function DirectSubtitle(props: SubtitleProps): ReactElement {
  const busy = useBusyText(props.peerId)
  return (
    <StatusLine
      typing={props.typingLabel}
      status={props.peerStatus}
      busy={busy}
      presence={props.peerPresence}
    />
  )
}
