import { type ReactElement } from 'react'
import { Route, Routes, useParams } from 'react-router'

import { Box } from '@linagora/twake-mui'
import { Typography } from '@linagora/twake-mui'

import { ThreePane } from '@/ds/ThreePane/ThreePane'

import { ChatPane } from './ChatPane'
import { InfoPanel } from './InfoPanel'
import { RoomList } from './RoomList'
import { SecurityBanner } from './SecurityBanner'
import { useI18n } from './useI18n'

function EmptyChat(): ReactElement {
  const { t } = useI18n()
  return (
    <Box sx={{ flex: 1, display: 'grid', placeItems: 'center' }}>
      <Typography color="text.secondary">{t('rooms.none')}</Typography>
    </Box>
  )
}

function RoomRoute({ part }: { part: 'chat' | 'info' }): ReactElement {
  const { roomId = '' } = useParams()
  const id = decodeURIComponent(roomId)
  return part === 'chat' ? (
    <ChatPane key={id} roomId={id} />
  ) : (
    <InfoPanel key={id} roomId={id} />
  )
}

export function RoomsScreen(): ReactElement {
  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <SecurityBanner />
      <Box sx={{ flex: 1, minHeight: 0 }}>
        <Routes>
          <Route
            path="/rooms/:roomId"
            element={
              <ThreePane
                start={<RoomList />}
                main={<RoomRoute part="chat" />}
                end={<RoomRoute part="info" />}
              />
            }
          />
          <Route
            path="*"
            element={<ThreePane start={<RoomList />} main={<EmptyChat />} />}
          />
        </Routes>
      </Box>
    </Box>
  )
}
