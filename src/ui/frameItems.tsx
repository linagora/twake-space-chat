import { Bell, Discuss, Icon, Peoples, Setting } from '@linagora/twake-icons'

import { type BottomNavItem } from '@/ds/BottomNav/BottomNav'
import {
  BellFilled,
  DiscussFilled,
  PeoplesFilled,
  SettingFilled
} from '@/ds/icons'

import { type Translate } from './useI18n'

export type FrameTab = 'contacts' | 'activity' | 'chat' | 'settings'

/** The sections of the app, for the live screen and for the last list alike. */
export function frameItems(
  t: Translate,
  {
    selected,
    mentionCount = 0,
    unreadCount = 0,
    onOpen
  }: {
    selected: FrameTab
    mentionCount?: number
    unreadCount?: number
    onOpen: (tab: FrameTab) => void
  }
): readonly BottomNavItem[] {
  return [
    {
      key: 'contacts',
      icon: <Icon icon={Peoples} />,
      selectedIcon: <Icon icon={PeoplesFilled} />,
      label: t('frame.contacts'),
      isSelected: selected === 'contacts',
      'data-testid': 'nav-contacts',
      onClick: () => {
        onOpen('contacts')
      }
    },
    {
      key: 'activity',
      icon: <Icon icon={Bell} />,
      selectedIcon: <Icon icon={BellFilled} />,
      label: t('activity.title'),
      isSelected: selected === 'activity',
      badge: {
        count: mentionCount,
        label: t('activity.mentionCount', { smart_count: mentionCount }),
        isAlert: true
      },
      'data-testid': 'nav-activity',
      onClick: () => {
        onOpen('activity')
      }
    },
    {
      key: 'chat',
      icon: <Icon icon={Discuss} />,
      selectedIcon: <Icon icon={DiscussFilled} />,
      label: t('frame.chat'),
      isSelected: selected === 'chat',
      badge: {
        count: unreadCount,
        label: t('rooms.unread', { smart_count: unreadCount })
      },
      'data-testid': 'nav-chat',
      onClick: () => {
        onOpen('chat')
      }
    },
    {
      key: 'settings',
      icon: <Icon icon={Setting} />,
      selectedIcon: <Icon icon={SettingFilled} />,
      label: t('rooms.settings'),
      isSelected: selected === 'settings',
      'data-testid': 'open-settings',
      onClick: () => {
        onOpen('settings')
      }
    }
  ]
}
