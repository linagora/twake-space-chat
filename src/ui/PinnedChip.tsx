import { useQuery } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Icon, Pin } from '@linagora/twake-icons'

import { IconAction } from '@/ds/IconAction/IconAction'
import { useWheelStep } from '@/ds/PinnedBanner/useWheelStep'
import { PinnedPill } from '@/ds/PinnedPill/PinnedPill'

import { useChatApp } from './chatAppContext'
import { pinsQuery } from './queries'
import {
  pinCounter,
  pinsIn,
  preview,
  spokenPreview,
  useShownPin
} from './shownPin'
import { useI18n } from './useI18n'

/**
 * The pinned messages of a room in the line of its header: a pill with the
 * pin icon, the first line of the shown pin and, with several, « 1/5 »; or,
 * below the `md` breakpoint, a pin icon button alone. Both open the pane of
 * all the pins (`onShowPins`). The wheel over the pill browses them.
 *
 * How it works: reads the pins of the room with TanStack Query (`pinsQuery`)
 * and picks the shown one with `useShownPin`, as the banner of a thread does
 * (PinnedBar). Renders nothing while there is no pin to show; the header has
 * a fixed height, so nothing jumps when it appears.
 *
 * Used by: ChatPaneHeader (the pill before the group of actions, the button
 * first in it).
 */
export function PinnedChip({
  roomId,
  isButton,
  onShowPins
}: {
  roomId: string
  /** Below `md`: the icon alone, no preview. */
  isButton: boolean
  onShowPins?: (() => void) | undefined
}): ReactElement | null {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data } = useQuery(pinsQuery(app, accountKey, roomId))
  const pinned = pinsIn(data?.messages ?? [])
  const { index, step } = useShownPin(pinned)
  const onWheel = useWheelStep(step)
  const shown = pinned[index]
  if (!shown) return null
  if (isButton)
    return (
      <IconAction
        label={t('chat.pinnedAll')}
        data-testid="pinned-button"
        onClick={onShowPins}
      >
        <Icon icon={Pin} />
      </IconAction>
    )
  const counter = pinCounter(t, index, pinned.length)
  return (
    <PinnedPill
      data-testid="pinned-chip"
      // Named in words: the counter would be read as a date
      label={[t('chat.pinned'), counter?.spoken, spokenPreview(shown)]
        .filter(Boolean)
        .join(', ')}
      text={preview(shown)}
      counter={counter?.text}
      onClick={onShowPins}
      onWheel={onWheel}
    />
  )
}
