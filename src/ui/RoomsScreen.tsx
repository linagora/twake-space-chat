import { useState, type ReactElement } from 'react'
import { Route, Routes, useParams } from 'react-router'

import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { ChatShell } from '@/ds/ChatShell/ChatShell'

import { ChatPane } from './ChatPane'
import { InfoPanel } from './InfoPanel'
import { RoomList } from './RoomList'
import { SecurityBanner } from './SecurityBanner'
import { useI18n } from './useI18n'

function RoomScreen(): ReactElement {
  const { roomId = '' } = useParams()
  const id = decodeURIComponent(roomId)
  const [isInfoOpen, setIsInfoOpen] = useState(true)

  return (
    <ChatShell
      banner={<SecurityBanner />}
      start={<RoomList />}
      main={
        <ChatPane
          key={id}
          roomId={id}
          isInfoOpen={isInfoOpen}
          onToggleInfo={() => {
            setIsInfoOpen(open => !open)
          }}
        />
      }
      end={isInfoOpen ? <InfoPanel key={id} roomId={id} /> : undefined}
    />
  )
}

function NoRoomScreen(): ReactElement {
  const { t } = useI18n()
  return (
    <ChatShell
      banner={<SecurityBanner />}
      start={<RoomList />}
      main={<CenteredState text={t('rooms.none')} />}
    />
  )
}

export function RoomsScreen(): ReactElement {
  return (
    <Routes>
      <Route path="/rooms/:roomId" element={<RoomScreen />} />
      <Route path="*" element={<NoRoomScreen />} />
    </Routes>
  )
}
