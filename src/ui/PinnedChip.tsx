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

export function PinnedChip({
  roomId,
  isButton,
  onShowPins
}: {
  roomId: string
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
