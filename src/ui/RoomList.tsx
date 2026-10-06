import { useMutation, useQuery } from '@tanstack/react-query'
import { Fragment, useEffect, useState, type ReactElement } from 'react'
import { useMatch, useNavigate } from 'react-router'

import { Ai, Bell, Icon, Plus, Previous, Setting } from '@linagora/twake-icons'
import {
  IconButton,
  Divider,
  Menu,
  MenuItem,
  List,
  ListSkeleton,
  Typography
} from '@linagora/twake-mui'

import { APP_VERSION } from '@/app/config'
import { useSession } from '@/app/session'
import { type RoomListEntry } from '@/application/useCases/fetchRoomList'
import { computeTotalUnread } from '@/domain/readState'
import { RoomRow } from '@/ds/RoomRow/RoomRow'
import { SearchField } from '@/ds/SearchField/SearchField'
import { SectionTitle } from '@/ds/SectionTitle/SectionTitle'
import { Stack } from '@/ds/Stack/Stack'

import { useAnalyticsConsent } from './AnalyticsConsentBar'
import { CreateRoomDialog } from './CreateRoomDialog'
import { InvitesSection } from './InvitesSection'
import { NotificationSettingsDialog } from './NotificationSettingsDialog'
import { RoomRowMenu } from './RoomRowMenu'
import { SecurityDialog } from './SecurityDialog'
import { useChatApp } from './chatAppContext'
import { roomListQuery, syncStateQuery } from './queries'
import { useI18n } from './useI18n'
import { useMyBot } from './useMyBot'
import { useThemeMode, type ThemeMode } from './useThemeMode'

const THEME_MODES: readonly ThemeMode[] = ['system', 'light', 'dark']

/** Set once the room list first shows rooms (time to the room list). */
const ROOM_LIST_MARK = 'twake-chat:room-list'

export function RoomList(): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId, twakeSpaceUrl } = useChatApp()
  const analyticsConsent = useAnalyticsConsent()
  const { signOut } = useSession()
  const [isSecurityOpen, setIsSecurityOpen] = useState(false)
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false)
  const themeMode = useThemeMode()
  const [settingsMenu, setSettingsMenu] = useState<HTMLElement | null>(null)
  const navigate = useNavigate()
  const myBot = useMyBot()
  // The direct room with the assistant of the user (D27): opened in place
  const openAssistant = useMutation({
    mutationFn: async () => {
      const result = await app.openMyAssistant?.('pointer')
      if (!result?.ok) throw new Error(result?.error ?? 'no_assistant')
      return result.roomId
    },
    onSuccess: roomId => {
      void navigate(`/rooms/${encodeURIComponent(roomId)}`)
    }
  })
  const match = useMatch('/rooms/:roomId')
  const selectedId = match?.params.roomId
    ? decodeURIComponent(match.params.roomId)
    : null
  const isActivity = useMatch('/activity') !== null
  const [filter, setFilter] = useState('')
  const [isCreating, setIsCreating] = useState(false)
  const { data: entries = [] } = useQuery(roomListQuery(app, accountKey))
  // The time to the room list, read by the perf e2e test: the first time
  // rooms are on screen in this page
  const hasRooms = entries.length > 0
  useEffect(() => {
    if (hasRooms && performance.getEntriesByName(ROOM_LIST_MARK).length === 0) {
      performance.mark(ROOM_LIST_MARK)
    }
  }, [hasRooms])
  const mentionCount = computeTotalUnread(
    entries.map(entry => entry.unread)
  ).mentionCount
  const { data: syncState = 'initial' } = useQuery(
    syncStateQuery(app, accountKey)
  )
  const isSyncing = syncState === 'initial'

  const needle = filter.trim().toLowerCase()
  const visible = entries.filter(entry =>
    (entry.room.name || entry.room.id).toLowerCase().includes(needle)
  )
  const sections: [string, RoomListEntry[]][] = [
    [t('rooms.spaces'), visible.filter(entry => entry.room.isSpace)],
    [
      t('rooms.channels'),
      visible.filter(
        entry => !entry.room.isSpace && entry.room.kind !== 'direct'
      )
    ],
    [t('rooms.directs'), visible.filter(entry => entry.room.kind === 'direct')]
  ]

  return (
    <>
      <Stack direction="row" align="center" gap={1} paddingX={2} paddingY={1.5}>
        {twakeSpaceUrl ? (
          // Twake Space links here (D15): the way back
          <IconButton
            component="a"
            href={twakeSpaceUrl}
            aria-label={t('rooms.backToSpace')}
            title={t('rooms.backToSpace')}
            data-testid="back-to-space"
            onClick={() => {
              app.trackUiAction({
                name: 'twake_space_opened',
                input: 'pointer'
              })
            }}
          >
            <Icon icon={Previous} />
          </IconButton>
        ) : null}
        <Stack grow>
          <Typography variant="h5" component="h1">
            {t('rooms.title')}
          </Typography>
          <Typography variant="caption" color="text.secondary" noWrap>
            {t('rooms.account', { name: userId })}
          </Typography>
        </Stack>
        {myBot && app.openMyAssistant ? (
          <IconButton
            aria-label={t('assistant.open')}
            title={t('assistant.open')}
            data-testid="open-assistant"
            disabled={openAssistant.isPending}
            onClick={() => {
              openAssistant.mutate()
            }}
          >
            <Icon icon={Ai} />
          </IconButton>
        ) : null}
        <IconButton
          aria-label={t('create.title')}
          title={t('create.title')}
          data-testid="create-room"
          onClick={() => {
            setIsCreating(true)
          }}
        >
          <Icon icon={Plus} />
        </IconButton>
        <IconButton
          aria-label={t('rooms.settings')}
          title={t('rooms.settings')}
          aria-haspopup="menu"
          aria-expanded={settingsMenu !== null}
          data-testid="open-settings"
          onClick={event => {
            app.trackUiAction({
              name: 'settings_opened',
              what: 'menu',
              input: 'pointer'
            })
            setSettingsMenu(event.currentTarget)
          }}
        >
          <Icon icon={Setting} />
        </IconButton>
        <Menu
          anchorEl={settingsMenu}
          open={settingsMenu !== null}
          onClose={() => {
            setSettingsMenu(null)
          }}
        >
          <MenuItem
            data-testid="open-notifications"
            onClick={() => {
              setSettingsMenu(null)
              app.trackUiAction({
                name: 'settings_opened',
                what: 'notifications',
                input: 'pointer'
              })
              setIsNotificationsOpen(true)
            }}
          >
            {t('notifications.title')}
          </MenuItem>
          {THEME_MODES.map(choice => (
            <MenuItem
              key={choice}
              data-testid={`theme-${choice}`}
              selected={choice === themeMode.mode}
              aria-checked={choice === themeMode.mode}
              role="menuitemradio"
              onClick={() => {
                setSettingsMenu(null)
                app.trackUiAction({
                  name: 'theme_changed',
                  mode: choice,
                  input: 'pointer'
                })
                themeMode.setMode(choice)
              }}
            >
              {t(`theme.choice.${choice}`)}
            </MenuItem>
          ))}
          {analyticsConsent ? (
            <MenuItem
              data-testid="toggle-analytics"
              role="menuitemcheckbox"
              aria-checked={analyticsConsent.choice === true}
              selected={analyticsConsent.choice === true}
              onClick={() => {
                setSettingsMenu(null)
                analyticsConsent.choose(analyticsConsent.choice !== true)
              }}
            >
              {t('analytics.setting')}
            </MenuItem>
          ) : null}
          <Divider />
          <MenuItem
            data-testid="open-security"
            onClick={() => {
              setSettingsMenu(null)
              app.trackUiAction({
                name: 'settings_opened',
                what: 'devices',
                input: 'pointer'
              })
              setIsSecurityOpen(true)
            }}
          >
            {t('devices.title')}
          </MenuItem>
          <MenuItem
            onClick={() => {
              setSettingsMenu(null)
              void signOut()
            }}
          >
            {t('rooms.signOut')}
          </MenuItem>
          {/* For support: which release is running */}
          <MenuItem disabled data-testid="app-version">
            {t('rooms.version', { version: APP_VERSION })}
          </MenuItem>
        </Menu>
        <SecurityDialog
          open={isSecurityOpen}
          onClose={() => {
            setIsSecurityOpen(false)
          }}
        />
        <NotificationSettingsDialog
          open={isNotificationsOpen}
          onClose={() => {
            setIsNotificationsOpen(false)
          }}
        />
      </Stack>
      <Stack paddingX={2} paddingY={0.5}>
        <SearchField
          size="small"
          placeholder={t('rooms.search')}
          value={filter}
          onChange={event => {
            // Once per search, never the text typed
            if (filter === '' && event.target.value !== '') {
              app.trackUiAction({
                name: 'room_list_filtered',
                input: 'keyboard'
              })
            }
            setFilter(event.target.value)
          }}
          onClear={() => {
            setFilter('')
          }}
        />
      </Stack>
      <Stack
        grow
        scroll
        data-testid="room-list"
        onNearEnd={() => {
          if (needle === '') void app.loadMoreRooms()
        }}
      >
        <List dense>
          <RoomRow
            data-testid="open-activity"
            name={t('activity.title')}
            avatar={<Icon icon={Bell} size={20} />}
            unreadCount={0}
            hasMention={mentionCount > 0}
            unreadLabel={t('activity.mentionCount', {
              smart_count: mentionCount
            })}
            isSelected={isActivity}
            onOpen={() => {
              void navigate('/activity')
            }}
          />
        </List>
        <InvitesSection />
        {isSyncing && entries.length === 0 ? <ListSkeleton count={8} /> : null}
        {sections.map(([title, rows]) =>
          rows.length === 0 ? null : (
            <Fragment key={title}>
              <SectionTitle>{title}</SectionTitle>
              <List dense>
                {rows.map(entry => (
                  <RoomRow
                    key={entry.room.id}
                    data-testid="room-row"
                    name={entry.room.name || entry.room.id}
                    unreadCount={entry.unread.unreadCount}
                    hasMention={entry.unread.mentionCount > 0}
                    unreadLabel={t('rooms.unread', {
                      smart_count: entry.unread.unreadCount
                    })}
                    isSelected={entry.room.id === selectedId}
                    menu={<RoomRowMenu entry={entry} />}
                    onOpen={() => {
                      void navigate(
                        `/rooms/${encodeURIComponent(entry.room.id)}`
                      )
                    }}
                  />
                ))}
              </List>
            </Fragment>
          )
        )}
        {!isSyncing && visible.length === 0 ? (
          <Stack padding={2}>
            <Typography variant="body2" color="text.secondary">
              {t('rooms.empty')}
            </Typography>
          </Stack>
        ) : null}
      </Stack>
      {isCreating ? (
        <CreateRoomDialog
          open
          onClose={() => {
            setIsCreating(false)
          }}
        />
      ) : null}
    </>
  )
}
