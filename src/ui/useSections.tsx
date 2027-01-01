import { useQuery } from '@tanstack/react-query'
import { useMatch, useNavigate } from 'react-router'

import { useMediaQuery, useTheme } from '@linagora/twake-mui'

import { computeTotalUnread } from '@/domain/readState'
import { type BottomNavItem } from '@/ds/BottomNav/BottomNav'

import { addOtherAccounts, useAccountsUnread } from './accounts'
import { useChatApp } from './chatAppContext'
import { frameItems, type FrameTab } from './frameItems'
import { roomListQuery } from './queries'
import { useI18n } from './useI18n'

function useIsActivity(): boolean {
  const onActivity = useMatch('/activity') !== null
  const onRoomActivity = useMatch('/rooms/:roomId/activity') !== null
  return onActivity || onRoomActivity
}

export function useSections(): readonly BottomNavItem[] {
  const { t } = useI18n()
  const { app, userId, accountKey } = useChatApp()
  const navigate = useNavigate()
  const isSettings = useMatch('/settings/*') !== null
  const openRoom = useMatch('/rooms/:roomId/*')?.params.roomId
  const isNarrow = useMediaQuery(useTheme().breakpoints.down('md'))
  const tabBase = openRoom && !isNarrow ? `/rooms/${openRoom}` : ''
  const onContacts = useMatch('/contacts') !== null
  const onRoomContacts = useMatch('/rooms/:roomId/contacts') !== null
  const isContacts = onContacts || onRoomContacts
  const isActivity = useIsActivity()
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  const own = computeTotalUnread(entries.map(entry => entry.unread))
  const mentionCount = addOtherAccounts(
    own,
    useAccountsUnread(),
    userId
  ).mentionCount
  const paths: Record<FrameTab, string> = {
    contacts: `${tabBase}/contacts`,
    activity: `${tabBase}/activity`,
    chat: tabBase || '/',
    settings: '/settings'
  }
  return frameItems(t, {
    selected: isSettings
      ? 'settings'
      : isContacts
        ? 'contacts'
        : isActivity
          ? 'activity'
          : 'chat',
    mentionCount,
    unreadCount: own.unreadCount,
    onOpen: tab => {
      app.tracking.trackUiAction(
        tab === 'settings'
          ? { name: 'settings_opened', what: 'screen', input: 'pointer' }
          : {
              name: 'app_frame_used',
              target: tab === 'chat' ? 'discussions' : tab,
              input: 'pointer'
            }
      )
      void navigate(paths[tab])
    }
  })
}
