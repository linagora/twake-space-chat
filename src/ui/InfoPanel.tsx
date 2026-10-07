import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import {
  Ai,
  Bell,
  Check,
  Copy,
  Cross,
  File,
  Icon,
  Magnifier
} from '@linagora/twake-icons'
import {
  Button,
  Checkbox,
  CircularProgress,
  Collapse,
  FormControlLabel,
  Link,
  Menu,
  MenuItem,
  TextField,
  List,
  ListItem,
  ListItemButton,
  ListItemText,
  Tab,
  Tabs,
  Typography
} from '@linagora/twake-mui'

import { type SearchMessagesResult } from '@/application/useCases/roomActions'
import { type NotificationLevel } from '@/domain/notifications'
import { Arriving } from '@/ds/Arriving/Arriving'
import { Highlight } from '@/ds/Highlight/Highlight'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { PanelCard } from '@/ds/PanelCard/PanelCard'
import { PanelTile, PanelTiles } from '@/ds/PanelTile/PanelTile'
import { SearchField } from '@/ds/SearchField/SearchField'
import { Stack } from '@/ds/Stack/Stack'
import { EASE_OUT } from '@/ds/motion'

import { JumpToDate } from './JumpToDate'
import { PersonAvatar } from './PersonAvatar'
import { PinnedMessages } from './PinnedMessages'
import { RoomMembers } from './RoomMembers'
import { RoomSettings } from './RoomSettings'
import { SpaceChannels } from './SpaceChannels'
import { useChatApp } from './chatAppContext'
import {
  chatKeys,
  chatViewQuery,
  roomListQuery,
  sharedContentQuery
} from './queries'
import { setRoomSearchMatches } from './roomSearchMatches'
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

function RoomSearch({ roomId }: { roomId: string }): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  // A message found opens in the conversation, the side pane stays
  const show = (messageId: string): void => {
    setSearchParams(params => {
      params.set('event', messageId)
      return params
    })
  }
  const [query, setQuery] = useState('')
  const [senderId, setSenderId] = useState('')
  const [since, setSince] = useState('')
  const [hasFile, setHasFile] = useState(false)
  const [isAdvanced, setIsAdvanced] = useState(false)
  const [result, setResult] = useState<SearchMessagesResult | null>(null)
  const { data: members = [] } = useQuery({
    queryKey: ['roomMembers', accountKey, roomId],
    queryFn: () => app.fetchMembers(roomId)
  })
  const search = useMutation({
    mutationFn: () =>
      app.searchMessages(
        roomId,
        {
          query,
          // Folded, the advanced search filters nothing
          senderId: !isAdvanced || senderId === '' ? null : senderId,
          since: !isAdvanced || since === '' ? null : new Date(since).getTime(),
          hasFile: isAdvanced && hasFile
        },
        'keyboard'
      ),
    onSuccess: found => {
      setResult(found)
      if (!found.ok) return
      // The bar under the header goes through them, from the newest
      setRoomSearchMatches(
        accountKey,
        roomId,
        found.messages.length === 0
          ? null
          : {
              query,
              messageIds: found.messages.map(message => message.messageId)
            }
      )
      const newest = found.messages[0]
      if (newest) show(newest.messageId)
    }
  })

  return (
    <Stack paddingX={2} paddingY={1} gap={1}>
      {/* The field is a form of its own (SearchBar of twake-mui): never
          inside another one, whose submit would reload the page */}
      <SearchField
        size="small"
        placeholder={t('info.searchPlaceholder')}
        value={query}
        onChange={event => {
          setQuery(event.target.value)
        }}
        // Replaces the handler of SearchBar, which spreads its props after
        // it: the page must not be submitted
        onSubmit={event => {
          event.preventDefault()
          search.mutate()
        }}
        onClear={() => {
          setQuery('')
          setResult(null)
          setRoomSearchMatches(accountKey, roomId, null)
        }}
        componentsProps={{
          inputBase: { inputProps: { 'data-testid': 'room-search' } }
        }}
      />
      {/* The author, the date and the files: an advanced search, folded */}
      <Stack direction="row">
        <Button
          size="small"
          aria-expanded={isAdvanced}
          data-testid="search-advanced"
          onClick={() => {
            setIsAdvanced(!isAdvanced)
            app.trackUiAction({
              name: 'room_search_advanced_toggled',
              roomId,
              isOpen: !isAdvanced,
              input: 'pointer'
            })
          }}
        >
          {t('info.searchAdvanced')}
        </Button>
      </Stack>
      {/* Unfolds under its button (D34), as a space in the room list */}
      <Collapse in={isAdvanced} timeout={200} easing={EASE_OUT} unmountOnExit>
        <form
          onSubmit={event => {
            event.preventDefault()
            search.mutate()
          }}
        >
          <Stack gap={1}>
            <TextField
              select
              size="small"
              label={t('info.searchAuthor')}
              value={senderId}
              slotProps={{ htmlInput: { 'data-testid': 'search-author' } }}
              onChange={event => {
                setSenderId(event.target.value)
              }}
            >
              <MenuItem value="">{t('info.searchAnyone')}</MenuItem>
              {members.map(member => (
                <MenuItem key={member.userId} value={member.userId}>
                  {member.name}
                </MenuItem>
              ))}
            </TextField>
            <TextField
              type="date"
              size="small"
              label={t('info.searchSince')}
              value={since}
              slotProps={{ inputLabel: { shrink: true } }}
              onChange={event => {
                setSince(event.target.value)
              }}
            />
            <FormControlLabel
              control={
                <Checkbox
                  checked={hasFile}
                  onChange={event => {
                    setHasFile(event.target.checked)
                  }}
                />
              }
              label={t('info.searchHasFile')}
            />
            <Button
              type="submit"
              variant="contained"
              data-testid="search-submit"
            >
              {t('info.search')}
            </Button>
          </Stack>
        </form>
      </Collapse>
      {/* The count, said when a search ends (WCAG 4.1.3) */}
      <LiveStatus
        text={
          result?.ok
            ? result.messages.length === 0
              ? t('info.searchNone')
              : t('info.searchResults', { count: result.messages.length })
            : ''
        }
      />
      {result?.ok ? (
        <Stack data-testid="search-results">
          <Typography variant="caption" color="text.secondary">
            {result.messages.length === 0
              ? t('info.searchNone')
              : t('info.searchResults', { count: result.messages.length })}
            {result.isComplete ? '' : ` ${t('info.searchIncomplete')}`}
          </Typography>
          <List dense>
            {result.messages.slice(0, 20).map(message => (
              <ListItem key={message.messageId} disablePadding>
                <ListItemButton
                  data-testid="search-result"
                  onClick={() => {
                    show(message.messageId)
                    app.trackUiAction({
                      name: 'search_result_opened',
                      roomId,
                      input: 'pointer'
                    })
                  }}
                >
                  <ListItemText
                    primary={<Highlight text={message.text} query={query} />}
                    secondary={message.senderName}
                    slotProps={{ primary: { variant: 'body2', noWrap: true } }}
                  />
                </ListItemButton>
              </ListItem>
            ))}
          </List>
        </Stack>
      ) : null}
    </Stack>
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
  const [isCopied, setIsCopied] = useState(false)
  const [levelMenu, setLevelMenu] = useState<HTMLElement | null>(null)
  const myBot = useMyBot()
  const { data: permissions } = useQuery({
    queryKey: ['permissions', accountKey, roomId],
    queryFn: () => app.fetchPermissions(roomId)
  })
  const { data: members = [] } = useQuery({
    queryKey: ['members', accountKey, roomId],
    queryFn: () => app.fetchMembers(roomId)
  })
  // The owner of the room invites their assistant (D27); once in, no tile
  const canInviteAssistant =
    myBot !== null &&
    app.inviteMyAssistant !== null &&
    permissions !== undefined &&
    permissions.canInvite &&
    permissions.ownPowerLevel >= 100 &&
    !members.some(member => member.userId === myBot.userId)
  const inviteAssistant = useMutation({
    mutationFn: async () => {
      const result = await app.inviteMyAssistant?.(roomId, 'pointer')
      if (!result?.ok) throw new Error(result?.error ?? 'no_assistant')
    },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: ['members', accountKey, roomId]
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
      <Stack data-testid="info-panel" align="center" padding={3}>
        <CircularProgress aria-label={t('common.loading')} />
      </Stack>
    )
  }

  const copyAlias = async (alias: string): Promise<void> => {
    await navigator.clipboard.writeText(alias)
    setIsCopied(true)
    // The tick answers the click, then the button offers to copy again
    setTimeout(() => {
      setIsCopied(false)
    }, 2000)
  }

  return (
    <Stack data-testid="info-panel">
      <Stack direction="row" justify="end" paddingX={1} paddingY={1}>
        <IconAction label={t('info.hide')} onClick={onClose}>
          <Icon icon={Cross} />
        </IconAction>
      </Stack>
      <Stack
        align="center"
        gap={1}
        paddingX={2}
        paddingY={3}
        textAlign="center"
      >
        <PersonAvatar
          name={info.name}
          mxcUrl={info.avatarUrl}
          size={112}
          isAssistant={assistant.isRoom(info.roomId)}
        />
        <Stack>
          <Typography variant="h4" component={level === 1 ? 'h1' : 'h2'}>
            {info.name}
          </Typography>
          <Typography variant="body1" color="text.secondary">
            {t('info.members', { smart_count: info.memberCount })}
          </Typography>
        </Stack>
      </Stack>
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
                          void copyAlias(info.shareAlias ?? '')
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
