import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'

import {
  Ai,
  Bell,
  CalendarToday,
  Check,
  Comment,
  Copy,
  Cross,
  Flag,
  Icon,
  Link,
  Magnifier,
  Pen,
  Previous
} from '@linagora/twake-icons'
import {
  Menu,
  MenuItem,
  Snackbar,
  ListItemIcon,
  ListItemText,
  Tab,
  Tabs,
  Typography
} from '@linagora/twake-mui'

import { type NotificationLevel } from '@/domain/notifications'
import { roomLink } from '@/domain/permalink'
import { isRoomOwner } from '@/domain/roomManagement'
import { Arriving } from '@/ds/Arriving/Arriving'
import { CenteredState } from '@/ds/CenteredState/CenteredState'
import { DetailHero, DetailPage } from '@/ds/DetailPage/DetailPage'
import { IconAction } from '@/ds/IconAction/IconAction'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { Loading } from '@/ds/Loading/Loading'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { PanelCard } from '@/ds/PanelCard/PanelCard'
import { PanelTile, PanelTiles } from '@/ds/PanelTile/PanelTile'
import { Stack } from '@/ds/Stack/Stack'
import { MoreVert, NotificationsOff } from '@/ds/icons'

import { EditRoomDialog } from './EditRoomDialog'
import { JumpToDate } from './JumpToDate'
import { PageSettings } from './PageSettings'
import { PersonAvatar } from './PersonAvatar'
import { PinnedMessages } from './PinnedMessages'
import { ReasonDialog } from './ReasonDialog'
import { useGifsSection } from './RoomGifsSection'
import { RoomMembers } from './RoomMembers'
import { usePublicPageSection } from './RoomPublicPageSection'
import { RoomSearch } from './RoomSearch'
import { RoomSettings } from './RoomSettings'
import { useSuggestionsSection } from './RoomSuggestionsSection'
import { SharedContent } from './SharedContent'
import { SpaceChannels } from './SpaceChannels'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import {
  chatKeys,
  chatViewQuery,
  membersQuery,
  permissionsQuery,
  roomListQuery
} from './queries'
import { useCopy } from './useCopy'
import { useI18n } from './useI18n'
import { useMyBot, useIsMyAssistant } from './useMyBot'
import { usePublicLink } from './usePublicLink'

type InfoTab = 'members' | 'media' | 'links' | 'files'
const INFO_TABS: readonly InfoTab[] = ['members', 'media', 'links', 'files']

const NOTIFICATION_LEVELS: readonly NotificationLevel[] = [
  'all',
  'mentions',
  'none'
]

const LEVEL_ICONS = {
  all: Bell,
  mentions: Comment,
  none: NotificationsOff
} as const satisfies Record<NotificationLevel, unknown>

/** After the panel closes, the focus goes back to the conversation. */
function focusLater(selector: string): void {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(selector)?.focus()
  })
}

/**
 * The info of a room, in place of its conversation (as the Flutter Twake
 * Chat): its avatar and name, Sound / Search, its description, then
 * its members and what was shared in it. Inside Twake Space, beside the
 * conversation (`isSide`, D103): a cross closes it.
 */
export function InfoPanel({
  roomId,
  isSide = false,
  startsSearching = false,
  onClose
}: {
  roomId: string
  isSide?: boolean
  /** Opened by the search of the header: the search is already shown. */
  startsSearching?: boolean
  onClose: () => void
}): ReactElement | null {
  const assistant = useIsMyAssistant()
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const { data: view } = useQuery(chatViewQuery(app, accountKey, roomId))
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const listedRoom = rooms?.find(entry => entry.room.id === roomId)?.room
  const isSpace = listedRoom?.isSpace ?? false
  const [tab, setTab] = useState<InfoTab>('members')
  const [isSearching, setIsSearching] = useState(startsSearching)
  const { isCopied, copy } = useCopy()
  const publicLink = usePublicLink(roomId)
  const [levelMenu, setLevelMenu] = useState<HTMLElement | null>(null)
  const [moreMenu, setMoreMenu] = useState<HTMLElement | null>(null)
  const [isReporting, setIsReporting] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [dateAnchor, setDateAnchor] = useState<HTMLElement | null>(null)
  const myBot = useMyBot()
  const suggestionsSection = useSuggestionsSection(roomId)
  const gifsSection = useGifsSection(roomId)
  const publicPageSection = usePublicPageSection(roomId)
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  // The owner of the room invites their assistant (D27); once in, no entry.
  // Never in an encrypted channel: there it reads one message on request
  // (D74); an encrypted direct conversation invites it from its header (D128)
  const canInviteAssistant =
    myBot !== null &&
    listedRoom !== undefined &&
    listedRoom.isEncrypted !== true &&
    app.assistant.inviteMyAssistant !== null &&
    permissions !== undefined &&
    isRoomOwner(permissions) &&
    !members.some(member => member.userId === myBot.userId)
  const inviteAssistant = useMutation({
    mutationFn: async () => {
      const result = await app.assistant.inviteMyAssistant?.(roomId, 'pointer')
      if (!result?.ok) throw new Error(result?.error ?? 'no_assistant')
    },
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.members(accountKey, roomId)
      })
  })
  const setLevel = useMutation({
    mutationFn: (level: NotificationLevel) =>
      app.rooms.setNotificationLevel(roomId, level, 'pointer'),
    onSuccess: () =>
      queryClient.invalidateQueries({
        queryKey: chatKeys.chatView(accountKey, roomId)
      })
  })
  /** Back to the conversation; a message opened from here shows in it. */
  const showConversation = (): void => {
    onClose()
    focusLater(
      isSide
        ? '[data-testid="info-toggle"]'
        : '[data-testid="pane-title-button"]'
    )
  }

  const info = view?.info
  const header = (
    <PaneHeader
      level={1}
      focusKey={roomId}
      title={t('info.title')}
      isTitleHidden={isSide}
      navigation={
        isSide ? undefined : (
          <IconAction
            label={t('info.hide')}
            data-testid="info-back"
            onClick={showConversation}
          >
            <Icon icon={Previous} />
          </IconAction>
        )
      }
      actions={
        <>
          {/* Who may change the room finds it at once, not under its tabs */}
          {/* A direct message keeps the name and picture of the other person */}
          {permissions?.canEditSettings &&
          view?.info &&
          listedRoom?.kind !== 'direct' ? (
            <IconAction
              label={t('info.edit')}
              data-testid="info-edit"
              onClick={() => {
                setIsEditing(true)
              }}
            >
              <Icon icon={Pen} />
            </IconAction>
          ) : null}
          <IconAction
            label={t('info.more')}
            data-testid="info-more"
            aria-haspopup="menu"
            onClick={event => {
              setMoreMenu(event.currentTarget)
            }}
          >
            <Icon icon={MoreVert} />
          </IconAction>
          {isSide ? (
            <IconAction
              label={t('info.hide')}
              data-testid="info-close"
              onClick={showConversation}
            >
              <Icon icon={Cross} />
            </IconAction>
          ) : null}
        </>
      }
    />
  )
  // The panel is there at once, even while the room loads: it takes the
  // place of the conversation and must not show an empty pane
  if (!info) {
    return (
      <DetailPage
        data-testid="info-panel"
        header={header}
        isInScroller={isSide}
      >
        {/* No room: the user is not in it, or no longer (D166) */}
        {view === null ? (
          <CenteredState text={t('chat.unavailable')} />
        ) : (
          <Loading label={t('common.loading')} />
        )}
      </DetailPage>
    )
  }
  const isMuted = info.notificationLevel !== 'all'
  // Between two people, no list of the two (D161)
  const tabs =
    listedRoom?.kind === 'direct'
      ? INFO_TABS.filter(each => each !== 'members')
      : INFO_TABS
  const shownTab = tabs.includes(tab) ? tab : 'media'

  return (
    <DetailPage data-testid="info-panel" header={header} isInScroller={isSide}>
      {/* The grey of the frame behind the white tiles (Flutter mockup) */}
      <DetailHero>
        <Stack align="center" gap={1} paddingX={2}>
          <PersonAvatar
            name={info.name}
            mxcUrl={info.avatarUrl}
            size={112}
            isAssistant={assistant.isRoom(info.roomId)}
          />
          <Stack align="center" textAlign="center">
            <Typography variant="h4" component="h2">
              {info.name}
            </Typography>
            {/* Between two people, no count: it is a direct message */}
            {listedRoom?.kind === 'direct' ? null : (
              <Typography variant="body1" color="text.secondary">
                {t('info.members', { smart_count: info.memberCount })}
              </Typography>
            )}
          </Stack>
        </Stack>
        <PanelTiles>
          <PanelTile
            data-testid="notifications"
            icon={<Icon icon={isMuted ? NotificationsOff : Bell} />}
            label={t(isMuted ? 'info.unmute' : 'info.mute')}
            isActive={isMuted}
            disabled={setLevel.isPending}
            hasMenu
            onClick={setLevelMenu}
          />
          <PanelTile
            icon={<Icon icon={Magnifier} />}
            label={t('info.search')}
            isActive={isSearching}
            onClick={() => {
              setIsSearching(open => !open)
            }}
          />
          {/* The page of the room for people without an account (D112) */}
          {publicLink.link ? (
            <PanelTile
              data-testid="info-public-link"
              icon={<Icon icon={publicLink.isCopied ? Check : Link} />}
              label={
                publicLink.isCopied ? t('info.copied') : t('info.publicLink')
              }
              onClick={publicLink.copy}
            />
          ) : null}
        </PanelTiles>
        {isSearching ? (
          <Stack paddingX={2}>
            <RoomSearch roomId={roomId} onShown={onClose} />
          </Stack>
        ) : null}
        <PanelCard
          sections={[
            {
              title: t('info.description'),
              // An empty topic says so, as an absent one
              // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
              content: info.description || t('info.noDescription')
            },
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
              : []),
            ...(suggestionsSection ? [suggestionsSection] : []),
            ...(gifsSection ? [gifsSection] : []),
            ...(publicPageSection ? [publicPageSection] : [])
          ]}
        />
      </DetailHero>
      <PinnedMessages roomId={roomId} onShown={onClose} />
      {isSpace ? <SpaceChannels spaceId={roomId} /> : null}
      <Tabs
        value={shownTab}
        variant="fullWidth"
        narrowed
        onChange={(_event, next: InfoTab) => {
          app.tracking.trackUiAction({
            name: 'shared_tab_opened',
            roomId,
            tab: next,
            input: 'pointer'
          })
          setTab(next)
        }}
      >
        {tabs.map(each => (
          <Tab
            key={each}
            value={each}
            label={t(each === 'members' ? 'info.membersTab' : `info.${each}`)}
            id={`info-tab-${each}`}
            data-testid={`info-tab-${each}`}
            aria-controls="info-tab-panel"
          />
        ))}
      </Tabs>
      {/* What the chosen tab shows, named by it (WAI-ARIA tabs) */}
      <div
        role="tabpanel"
        id="info-tab-panel"
        aria-labelledby={`info-tab-${shownTab}`}
      >
        {shownTab === 'members' ? (
          <RoomMembers
            roomId={roomId}
            spaceId={listedRoom?.parentSpaceIds[0]}
          />
        ) : (
          <SharedContent roomId={roomId} tab={shownTab} onShown={onClose} />
        )}
      </div>
      <PageSettings roomId={roomId} />
      {/* A direct message is never left (D109) */}
      {listedRoom?.kind === 'direct' ? null : (
        <RoomSettings
          info={info}
          isOpenToAll={listedRoom?.isOpenToAll === true}
        />
      )}
      {isEditing ? (
        <EditRoomDialog
          info={info}
          onClose={() => {
            setIsEditing(false)
          }}
        />
      ) : null}
      {/* « Copied », said: the name of the button changes unheard */}
      <LiveStatus text={isCopied ? t('info.copied') : ''} />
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
            <ListItemIcon>
              <Icon icon={LEVEL_ICONS[level]} />
            </ListItemIcon>
            <ListItemText
              primary={t(`info.levelChoice.${level}`)}
              secondary={t(`info.levelHelp.${level}`)}
            />
          </MenuItem>
        ))}
      </Menu>
      <Menu
        anchorEl={moreMenu}
        open={moreMenu !== null}
        onClose={() => {
          setMoreMenu(null)
        }}
      >
        <MenuItem
          data-testid="jump-to-date"
          onClick={() => {
            setDateAnchor(moreMenu)
            setMoreMenu(null)
          }}
        >
          <ListItemIcon>
            <Icon icon={CalendarToday} />
          </ListItemIcon>
          <ListItemText primary={t('info.jumpToDate')} />
        </MenuItem>
        {/* The link of the room in Twake Chat, as the mockup (D172) */}
        <MenuItem
          data-testid="share-room-link"
          onClick={() => {
            setMoreMenu(null)
            app.tracking.trackUiAction({
              name: 'room_link_copied',
              roomId,
              input: 'pointer'
            })
            void copy(roomLink(window.location.origin, roomId)).then(done => {
              setNotice(done ? t('info.linkCopied') : t('info.linkRefused'))
              return done
            })
          }}
        >
          <ListItemIcon>
            <Icon icon={Link} />
          </ListItemIcon>
          <ListItemText primary={t('info.shareLink')} />
        </MenuItem>
        {canInviteAssistant ? (
          <MenuItem
            data-testid="invite-assistant"
            disabled={inviteAssistant.isPending}
            onClick={() => {
              setMoreMenu(null)
              inviteAssistant.mutate()
            }}
          >
            <ListItemIcon>
              <Icon icon={Ai} />
            </ListItemIcon>
            <ListItemText primary={t('assistant.invite')} />
          </MenuItem>
        ) : null}
        <MenuItem
          data-testid="report-room"
          onClick={() => {
            setMoreMenu(null)
            setIsReporting(true)
          }}
        >
          <ListItemIcon>
            <Icon icon={Flag} />
          </ListItemIcon>
          <ListItemText primary={t('info.report')} />
        </MenuItem>
      </Menu>
      {isReporting ? (
        <ReasonDialog
          title={t('info.reportTitle')}
          text={t('info.reportText')}
          label={t('chat.reportReason')}
          confirmLabel={t('chat.report')}
          onClose={() => {
            setIsReporting(false)
          }}
          onConfirm={reason => {
            void app.rooms
              .reportRoom(roomId, reason, 'pointer')
              .then(result => {
                setNotice(
                  result.ok
                    ? t('info.reported')
                    : t('chat.actionFailed', {
                        reason: describeError(t, result.error)
                      })
                )
                return result
              })
          }}
        />
      ) : null}
      <Snackbar
        open={notice !== null}
        message={notice}
        data-testid="room-report-notice"
        // Time to read it, closed at will (WCAG 2.2.1)
        autoHideDuration={10_000}
        onClose={() => {
          setNotice(null)
        }}
      />
      <JumpToDate
        roomId={roomId}
        anchor={dateAnchor}
        onClose={() => {
          setDateAnchor(null)
        }}
        onJumped={onClose}
      />
    </DetailPage>
  )
}
