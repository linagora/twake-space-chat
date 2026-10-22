import { type ReactElement } from 'react'

import { List } from '@linagora/twake-mui'

import { InertPreview } from '@/ds/InertPreview/InertPreview'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { RoomRow, roomAvatarSize } from '@/ds/RoomRow/RoomRow'
import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'

import {
  type DisplayPreferences,
  useDisplayPreferences
} from './displayPreferences'
import { useI18n } from './useI18n'

interface Sample {
  name: string
  sender?: string
  preview: string
  time: string
  unread?: number
}

// Made-up rooms, the same in every language: only the layout is on show
const CHANNELS: readonly Sample[] = [
  {
    name: 'Design team',
    sender: 'Alice',
    preview: 'The new mockups are ready',
    time: '10:34',
    unread: 2
  },
  {
    name: 'Product',
    sender: 'Marc',
    preview: 'See you at the demo',
    time: 'Mon'
  }
]
const DIRECTS: readonly Sample[] = [
  { name: 'Sophie Martin', preview: 'Thanks, talk tomorrow', time: '09:12' },
  { name: 'Lucas Bernard', preview: 'Sent a photo', time: 'Sun' }
]

/**
 * The room list as the choices of the dialog make it (D261, updated): real
 * rows and titles on made-up rooms. Inert, so that nothing in it is a
 * control for the keyboard or a screen reader.
 */
export function PersonalizePreview({
  density: forcedDensity,
  roomOrder: forcedOrder
}: {
  /** What a card shows; the saved choice when left out. */
  density?: DisplayPreferences['density']
  roomOrder?: DisplayPreferences['roomOrder']
} = {}): ReactElement {
  const { t } = useI18n()
  const saved = useDisplayPreferences()
  const density = forcedDensity ?? saved.density
  const roomOrder = forcedOrder ?? saved.roomOrder
  const isDense = density === 'compact'
  const row = (sample: Sample): ReactElement => (
    <RoomRow
      key={sample.name}
      data-testid="preview-row"
      name={sample.name}
      sender={sample.sender}
      preview={sample.preview}
      time={sample.time}
      isDense={isDense}
      avatar={
        <NameAvatar name={sample.name} size={roomAvatarSize(0, isDense)} />
      }
      unreadCount={sample.unread ?? 0}
      hasMention={false}
      unreadLabel=""
      isSelected={false}
      onOpen={() => undefined}
    />
  )
  const all = [...CHANNELS, ...DIRECTS]
  return (
    <InertPreview
      data-testid="personalize-preview"
      data-density={density}
      data-room-order={roomOrder}
    >
      {roomOrder === 'sections' ? (
        <>
          <SectionTitle>{t('rooms.channels')}</SectionTitle>
          <List dense>{CHANNELS.map(row)}</List>
          <SectionTitle>{t('rooms.directs')}</SectionTitle>
          <List dense>{DIRECTS.map(row)}</List>
        </>
      ) : (
        <List dense>{all.map(row)}</List>
      )}
    </InertPreview>
  )
}
