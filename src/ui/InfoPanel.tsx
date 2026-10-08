import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import {} from 'react-router'

import {
  Ai,
  Bell,
  Check,
  Copy,
  File,
  Icon,
  Magnifier
} from '@linagora/twake-icons'
import {
  Link,
  Menu,
  MenuItem,
  List,
  ListItem,
  ListItemText,
  Tab,
  Tabs,
  Typography
} from '@linagora/twake-mui'

import {} from '@/application/useCases/search'
import { type NotificationLevel } from '@/domain/notifications'
import { isRoomOwner } from '@/domain/roomManagement'
import { Arriving } from '@/ds/Arriving/Arriving'
import {} from '@/ds/Highlight/Highlight'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { Loading } from '@/ds/Loading/Loading'
import { PanelCard } from '@/ds/PanelCard/PanelCard'
import { PanelHero } from '@/ds/PanelHero/PanelHero'
import { PanelTile, PanelTiles } from '@/ds/PanelTile/PanelTile'
import {} from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'
import {} from '@/ds/motion'

import { JumpToDate } from './JumpToDate'
import { PersonAvatar } from './PersonAvatar'
import { PinnedMessages } from './PinnedMessages'
import { RoomMembers } from './RoomMembers'
import { RoomSearch } from './RoomSearch'
import { RoomSettings } from './RoomSettings'
import { SpaceChannels } from './SpaceChannels'
import { useChatApp } from './chatAppContext'
import {
  chatKeys,
  chatViewQuery,
  memberDetailsQuery,
  permissionsQuery,
  roomListQuery,
  sharedContentQuery
} from './queries'
import {} from './roomSearchMatches'
import { useCopy } from './useCopy'
import { useI18n } from './useI18n'
import { useMyBot, useIsMyAssistant } from './useMyBot'
import { useSidePaneLevel } from './useSidePaneLevel'

type SharedTab = 'media' | 'links' | 'files'
const SHARED_TABS: readonly SharedTab[] = ['media', 'links', 'files']

function SharedList({
  roomId,
  tab
}: {
  roomId: string
  tab: SharedTab
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data } = useQuery(sharedContentQuery(app, accountKey, roomId))
  const rows: { key: string; label: string; href?: string }[] =
    tab === 'links'
      ? (data?.links ?? []).map(link => ({
          key: `${link.messageId}${link.url}`,
          label: link.url,
          href: link.url
        }))
      : (data?.[tab] ?? []).map(item => ({
          key: item.messageId,
          label: item.attachment.name
        }))

  if (rows.length === 0) {
    return (
      <Stack padding={2}>
        <Typography variant="body2" color="text.secondary">
          {t('info.nothing')}
        </Typography>
      </Stack>
    )
  }
  return (
    <List dense data-testid={`shared-${tab}`}>
      {rows.map(row => (
        <ListItem key={row.key} size="small" ellipsis>
          {row.href ? null : <Icon icon={File} size={16} />}
          <ListItemText
            ellipsis
            primary={
              row.href ? (
                <Link href={row.href} target="_blank" rel="noreferrer noopener">
                  {row.label}
                </Link>
              ) : (
                row.label
              )
            }
            slotProps={{ primary: { variant: 'body2', noWrap: true } }}
          />
        </ListItem>
      ))}
    </List>
  )
}

const NOTIFICATION_LEVELS: readonly NotificationLevel[] = [
  'all',
  'mentions',
  'none'
]

export function InfoPanel({
  roomId,
  startsSearching = false,
  onClose
}: {
  roomId: string
  /** Opened by the search of the header: the search is already shown. */
  startsSearching?: boolean
  onClose: () => void
}): ReactElement | null {
  const assistant = useIsMyAssistant()
  const level = useSidePaneLevel()
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { data: view } = useQuery(chatViewQuery(app, accountKey, roomId))
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const isSpace =
    rooms?.find(entry => entry.room.id === roomId)?.room.isSpace ?? false
  const [tab, setTab] = useState<SharedTab>('media')
  const [isSearching, setIsSearching] = useState(startsSearching)
  const { isCopied, copy } = useCopy()
  const [levelMenu, setLevelMenu] = useState<HTMLElement | null>(null)
  const myBot = useMyBot()
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const { data: members = [] } = useQuery(
    memberDetailsQuery(app, accountKey, roomId)
  )
  // The owner of the room invites their assistant (D27); once in, no tile
  const canInviteAssistant =
    myBot !== null &&
    app.inviteMyAssistant !== null &&
    permissions !== undefined &&
    isRoomOwner(permissions) &&
    !members.some(member => member.userId === myBot.userId)
  const inviteAssistant = useMutation({
    mutationFn: async () => {
      const result = await app.inviteMyAssistant?.(roomId, 'pointer')
      if (!result?.ok) throw new Error(result?.error ?? 'no_assistant')
    },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.memberDetails(accountKey, roomId)
      })
  })
  const setLevel = useMutation({
    mutationFn: (level: NotificationLevel) =>
      app.setNotificationLevel(roomId, level, 'pointer'),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.chatView(accountKey, roomId)
      })
  })

  const info = view?.info
  // The panel is there at once, even while the room loads: a phone shows it
  // alone and must not show an empty pane
  if (!info) {
    return (
      <div data-testid="info-panel">
        <Loading label={t('common.loading')} />
      </div>
    )
  }

  return (
    <Stack data-testid="info-panel">
      <PanelHero
        closeLabel={t('info.hide')}
        onClose={onClose}
        paddingY={3}
        avatar={
          <PersonAvatar
            name={info.name}
            mxcUrl={info.avatarUrl}
            size={112}
            isAssistant={assistant.isRoom(info.roomId)}
          />
        }
      >
        <Stack>
          <Typography variant="h4" component={level === 1 ? 'h1' : 'h2'}>
            {info.name}
          </Typography>
          <Typography variant="body1" color="text.secondary">
            {t('info.members', { smart_count: info.memberCount })}
          </Typography>
        </Stack>
      </PanelHero>
      <PanelTiles>
        <PanelTile
          data-testid="notifications"
          icon={<Icon icon={Bell} />}
          label={t(`info.level.${info.notificationLevel}`)}
          isActive={info.notificationLevel !== 'all'}
          disabled={setLevel.isPending}
          hasMenu
          onClick={setLevelMenu}
        />
        <Menu
          anchorEl={levelMenu}
          open={levelMenu !== null}
          onClose={() => {
            setLevelMenu(null)
          }}
        >
          {NOTIFICATION_LEVELS.map(level => (
            <MenuItem
              key={level}
              data-testid={`level-${level}`}
              // One choice of three: said checked, not only drawn selected
              role="menuitemradio"
              aria-checked={level === info.notificationLevel}
              selected={level === info.notificationLevel}
              onClick={() => {
                setLevelMenu(null)
                setLevel.mutate(level)
              }}
            >
              <ListItemText
                primary={t(`info.levelChoice.${level}`)}
                secondary={t(`info.levelHelp.${level}`)}
              />
            </MenuItem>
          ))}
        </Menu>
        <PanelTile
          icon={<Icon icon={Magnifier} />}
          label={t('info.search')}
          isActive={isSearching}
          onClick={() => {
            setIsSearching(open => !open)
          }}
        />
        <JumpToDate roomId={roomId} />
        {canInviteAssistant ? (
          <PanelTile
            data-testid="invite-assistant"
            icon={<Icon icon={Ai} />}
            label={t('assistant.invite')}
            disabled={inviteAssistant.isPending}
            onClick={() => {
              inviteAssistant.mutate()
            }}
          />
        ) : null}
      </PanelTiles>
      {isSearching ? <RoomSearch roomId={roomId} /> : null}
      <Stack paddingY={2}>
        <PanelCard
          sections={[
            ...(info.description
              ? [{ title: t('info.description'), content: info.description }]
              : []),
            ...(info.shareAlias
              ? [
                  {
                    title: t('info.shareLink'),
                    content: info.shareAlias,
                    action: (
                      <IconAction
                        size="small"
                        label={isCopied ? t('info.copied') : t('info.copy')}
                        onClick={() => {
                          void copy(info.shareAlias ?? '')
                        }}
                      >
                        {/* A new element at each change: the icon pops in */}
                        <Arriving
                          key={String(isCopied)}
                          isInline
                          from="scale(0.9)"
                          ms={150}
                          data-testid={isCopied ? 'link-copied' : 'link-copy'}
                        >
                          <Icon icon={isCopied ? Check : Copy} />
                        </Arriving>
                      </IconAction>
                    )
                  }
                ]
              : [])
          ]}
        />
      </Stack>
      <PinnedMessages roomId={roomId} />
      {isSpace ? <SpaceChannels spaceId={roomId} /> : null}
      <RoomMembers roomId={roomId} />
      <Tabs
        value={tab}
        variant="fullWidth"
        narrowed
        onChange={(_event, next: SharedTab) => {
          app.trackUiAction({
            name: 'shared_tab_opened',
            roomId,
            tab: next,
            input: 'pointer'
          })
          setTab(next)
        }}
      >
        {SHARED_TABS.map(each => (
          <Tab
            key={each}
            value={each}
            label={t(`info.${each}`)}
            id={`shared-tab-${each}`}
            aria-controls="shared-panel"
          />
        ))}
      </Tabs>
      {/* What the chosen tab shows, named by it (WAI-ARIA tabs) */}
      <div
        role="tabpanel"
        id="shared-panel"
        aria-labelledby={`shared-tab-${tab}`}
      >
        <SharedList roomId={roomId} tab={tab} />
      </div>
      {/* « Copied », said: the name of the button changes unheard */}
      <LiveStatus text={isCopied ? t('info.copied') : ''} />
      <RoomSettings
        key={`${info.name}|${info.description ?? ''}`}
        info={info}
      />
    </Stack>
  )
}
