import { type ReactElement, type ReactNode } from 'react'

import { type RoomInfo } from '@/domain/message'
import { StatusLine } from '@/ds/StatusLine/StatusLine'

import { type Translate } from './useI18n'
import { useBusyText } from './useStatus'

/** What the subtitle of the header reads. */
interface SubtitleProps {
  isDirect: boolean
  peerId: string | null
  peerStatus: string | null
  peerPresence: string | null
  typingLabel: string | null
  /** A bot account of an owner is in the room: its owner can read it (D937). */
  isReadByBotOwner: boolean
}

/**
 * « Pierre is typing… » in place of the members, as in the Flutter client; a
 * direct message never counts its two members.
 */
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

/**
 * Under the name of a direct message: what is typed, else the status, the
 * meeting the person is in (Twake Calendar) and their presence.
 */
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
