import { useQuery } from '@tanstack/react-query'
import { useMatch, useNavigate } from 'react-router'

import { Bell, Discuss, Icon, Peoples, Setting } from '@linagora/twake-icons'
import { useMediaQuery, useTheme } from '@linagora/twake-mui'

import { computeTotalUnread } from '@/domain/readState'
import { type BottomNavItem } from '@/ds/BottomNav/BottomNav'
import {
  BellFilled,
  DiscussFilled,
  PeoplesFilled,
  SettingFilled
} from '@/ds/icons'

import { addOtherAccounts, useAccountsUnread } from './accounts'
import { useChatApp } from './chatAppContext'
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
  return [
    {
      key: 'contacts',
      icon: <Icon icon={Peoples} />,
      selectedIcon: <Icon icon={PeoplesFilled} />,
      label: t('frame.contacts'),
      isSelected: isContacts,
      'data-testid': 'nav-contacts',
      onClick: () => {
        app.tracking.trackUiAction({
          name: 'app_frame_used',
          target: 'contacts',
          input: 'pointer'
        })
        void navigate(`${tabBase}/contacts`)
      }
    },
    {
      key: 'activity',
      icon: <Icon icon={Bell} />,
      selectedIcon: <Icon icon={BellFilled} />,
      label: t('activity.title'),
      isSelected: isActivity,
      badge: {
        count: mentionCount,
        label: t('activity.mentionCount', {
          smart_count: mentionCount
        }),
        isAlert: true
      },
      'data-testid': 'nav-activity',
      onClick: () => {
        app.tracking.trackUiAction({
          name: 'app_frame_used',
          target: 'activity',
          input: 'pointer'
        })
        void navigate(`${tabBase}/activity`)
      }
    },
    {
      key: 'chat',
      icon: <Icon icon={Discuss} />,
      selectedIcon: <Icon icon={DiscussFilled} />,
      label: t('frame.chat'),
      isSelected: !isSettings && !isContacts && !isActivity,
      badge: {
        count: own.unreadCount,
        label: t('rooms.unread', { smart_count: own.unreadCount })
      },
      'data-testid': 'nav-chat',
      onClick: () => {
        app.tracking.trackUiAction({
          name: 'app_frame_used',
          target: 'discussions',
          input: 'pointer'
        })
        void navigate(tabBase || '/')
      }
    },
    {
      key: 'settings',
      icon: <Icon icon={Setting} />,
      selectedIcon: <Icon icon={SettingFilled} />,
      label: t('rooms.settings'),
      isSelected: isSettings,
      'data-testid': 'open-settings',
      onClick: () => {
        app.tracking.trackUiAction({
          name: 'settings_opened',
          what: 'screen',
          input: 'pointer'
        })
        void navigate('/settings')
      }
    }
  ]
}
