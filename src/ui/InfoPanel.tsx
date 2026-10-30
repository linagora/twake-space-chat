import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import {
  Assistant,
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
  Email,
  Previous,
  Key
} from '@linagora/twake-icons'
import {
  Button,
  Divider,
  Alert,
  Menu,
  MenuItem,
  ListItemIcon,
  ListItemText,
  Tab,
  Tabs,
  Typography,
  useMediaQuery,
  useTheme,
  Snackbar
} from '@linagora/twake-mui'

import { canInviteAssistant } from '@/domain/assistantConsent'
import { type NotificationLevel } from '@/domain/notifications'
import { roomLink } from '@/domain/permalink'
import { isRoomOwner } from '@/domain/roomManagement'
import { Arriving } from '@/ds/Arriving/Arriving'
import { CenteredState } from '@/ds/CenteredState/CenteredState'
import {
  DetailHero,
  DetailPage,
  DetailSurface
} from '@/ds/DetailPage/DetailPage'
import { HeroPhoto, PhotoButton } from '@/ds/HeroPhoto/HeroPhoto'
import { IconAction } from '@/ds/IconAction/IconAction'
import { InfoSkeleton } from '@/ds/InfoSkeleton/InfoSkeleton'
import { LiveStatus } from '@/ds/LiveStatus/LiveStatus'
import { PaneHeader } from '@/ds/PaneHeader/PaneHeader'
import { ClampedText, PanelCard, PanelSurface } from '@/ds/PanelCard/PanelCard'
import { HeroName } from '@/ds/PanelHero/PanelHero'
import { PanelTile, PanelTiles } from '@/ds/PanelTile/PanelTile'
import { Stack } from '@/ds/Stack/Stack'
import { ToggleRow } from '@/ds/ToggleRow/ToggleRow'
import { ChatBubble, MoreVert, NotificationsOff, Videocam } from '@/ds/icons'

import { BlockAction } from './BlockAction'
import { ContactCard } from './ContactCard'
import { ShareContactAction, SharedChats } from './ContactExtras'
import { JumpToDate } from './JumpToDate'
import { useComposeMail } from './MailCompose'
import { PageSettings } from './PageSettings'
import { PersonAvatar } from './PersonAvatar'
import { PinnedMessages } from './PinnedMessages'
import { PinnedView } from './PinnedView'
import { ReasonDialog } from './ReasonDialog'
import { RoomEditPanel } from './RoomEditPanel'
import { RoomMembers } from './RoomMembers'
import { RoomSearch } from './RoomSearch'
import { RoomSettings } from './RoomSettings'
import { SharedContent } from './SharedContent'
import { SpaceChannels } from './SpaceChannels'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import {
  addressBookQuery,
  chatKeys,
  chatViewQuery,
  membersQuery,
  permissionsQuery,
  personQuery,
  roomListQuery
} from './queries'
import { useCopy } from './useCopy'
import { useI18n } from './useI18n'
import { useMediaUrl } from './useMediaUrl'
import { useMyBot, useIsMyAssistant } from './useMyBot'
import { usePublicLink } from './usePublicLink'
import { usePresenceText } from './useStatus'

export type InfoTab = 'members' | 'media' | 'links' | 'files'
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
 * The info of a room, beside its conversation (D192), on the « Contact info »
 * template (D188): its avatar and name, the tiles Message / Video / Search /
 * More, a card (the person, or the description and switches of the room),
 * then its members and what was shared in it. Inside Twake Space, beside the
 * conversation's frame (`isSide`, D103): a cross closes it, no title.
 */
export function InfoPanel({
  roomId,
  isSide = false,
  startsSearching = false,
  startsWithPins = false,
  initialTab = 'members',
  onClose
}: {
  roomId: string
  isSide?: boolean
  /** Opened by the search of the header: the search is already shown. */
  startsSearching?: boolean
  /** Opened by the pinned bar of several pins: their full view (Dxxx). */
  startsWithPins?: boolean
  /** The tab shown first (« Medias » of the header); `members` falls back to `media` in a direct message. */
  initialTab?: InfoTab
  onClose: () => void
}): ReactElement | null {
  const assistant = useIsMyAssistant()
  const { t } = useI18n()
  // Below 769 px the pane shows alone, the conversation behind it (D220)
  const isPaneAlone = useMediaQuery(useTheme().breakpoints.down('md'))
  const { app, accountKey, userId: ownUserId } = useChatApp()
  const [, setSearchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const { data: view } = useQuery(chatViewQuery(app, accountKey, roomId))
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const listedRoom = rooms?.find(entry => entry.room.id === roomId)?.room
  const isSpace = listedRoom?.isSpace ?? false
  const [tab, setTab] = useState<InfoTab>(initialTab)
  const [isSearching, setIsSearching] = useState(startsSearching)
  const [isShowingPins, setIsShowingPins] = useState(startsWithPins)
  const { isCopied, copy } = useCopy()
  const publicLink = usePublicLink(roomId)
  const [moreMenu, setMoreMenu] = useState<HTMLElement | null>(null)
  const [dateAnchor, setDateAnchor] = useState<HTMLElement | null>(null)
  const [isReporting, setIsReporting] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [isPhotoLarge, setIsPhotoLarge] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [isFailure, setIsFailure] = useState(false)
  const myBot = useMyBot()
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  const isDirect = listedRoom
    ? listedRoom.kind === 'direct'
    : view?.info.directUserId !== undefined
  // Between two people, the other one is the contact of the page
  const contact = isDirect
    ? members.find(member => member.userId !== ownUserId)
    : undefined
  const lastActive = usePresenceText(contact?.userId ?? null)
  // The e-mail ToM knows of that contact: a tile writes to it (D65). Read
  // again at each opening: the contact may have shared it since (#449)
  const { data: person } = useQuery({
    ...personQuery(app, accountKey, contact?.userId ?? ''),
    enabled: contact !== undefined,
    staleTime: 0
  })
  const contactEmail = person?.emails[0]
  // A person of the address book of the user is renamed there (ToM keeps
  // the name only: the e-mail and phone are theirs)
  const { data: addressBook = [] } = useQuery(addressBookQuery(app, accountKey))
  const contactEntry = addressBook.find(
    entry => entry.userId === contact?.userId
  )
  const contactId = contactEntry?.contactId
  const canEditContact =
    contact !== undefined &&
    (contactId !== undefined
      ? app.contacts.updateContact !== null
      : app.contacts.addContact !== null)
  const composeMail = useComposeMail()
  const [blockProblem, setBlockProblem] = useState<string | null>(null)
  // The owner of a group in the clear invites their assistant (D27, D367),
  // as from the header; elsewhere the header asks first (D128, D203)
  const canInvite =
    myBot !== null &&
    listedRoom !== undefined &&
    app.assistant.inviteMyAssistant !== null &&
    permissions !== undefined &&
    canInviteAssistant({
      isOwner: isRoomOwner(permissions),
      isEncrypted: listedRoom.isEncrypted === true,
      isDirect,
      hasAssistant: members.some(member => member.userId === myBot.userId)
    })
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
  // Encryption goes on for good, from the card of the contact (D203, D299)
  const encryptRoom = useMutation({
    mutationFn: async () => {
      const result = await app.rooms.encryptRoom(roomId, 'pointer')
      if (!result.ok) throw new Error(result.error)
    },
    onError: error => {
      setBlockProblem(
        t('settings.failed', { reason: describeError(t, error.message) })
      )
    }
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

  // The name the user gave a contact of their address book in « Edit »
  const info =
    view?.info && contactId !== undefined && contactEntry?.displayName
      ? { ...view.info, name: contactEntry.displayName }
      : view?.info
  const shareLink = info?.shareAlias
    ? roomLink(window.location.origin, info.shareAlias)
    : null
  // A press on the picture shows it across the pane (Telegram mockup)
  const largePhoto = useMediaUrl(
    isPhotoLarge ? (info?.avatarUrl ?? null) : null,
    640
  )
  const titleKind = isDirect
    ? 'contact'
    : isSpace
      ? 'space'
      : listedRoom &&
          (listedRoom.parentSpaceIds.length > 0 ||
            listedRoom.kind === 'broadcast' ||
            listedRoom.isPage)
        ? 'channel'
        : 'group'
  const header = (
    <PaneHeader
      level={1}
      focusKey={roomId}
      title={t(`info.title.${titleKind}`)}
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
          {/* A direct conversation has one « Edit »: the name of the person
              when they are in the address book (its encryption is a switch
              of the card, D299) */}
          {view?.info &&
          (isDirect ? canEditContact : permissions?.canEditSettings) ? (
            <Button
              size="small"
              data-testid="info-edit"
              onClick={() => {
                setIsEditing(true)
              }}
            >
              {t('info.edit')}
            </Button>
          ) : null}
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
  // The panel is there at once, even while the room loads: it must not
  // show an empty pane
  if (!info) {
    return (
      <DetailPage data-testid="info-panel" header={header} isInScroller>
        {/* No room: the user is not in it, or no longer (D166) */}
        {view === null ? (
          <CenteredState text={t('chat.unavailable')} />
        ) : (
          <InfoSkeleton
            label={t('common.loading')}
            data-testid="info-loading"
          />
        )}
      </DetailPage>
    )
  }
  // « Edit » takes the place of the info in the panel (D236)
  if (isEditing) {
    return (
      <RoomEditPanel
        info={info}
        isDirect={isDirect}
        contact={
          canEditContact ? { userId: contact.userId, contactId } : undefined
        }
        isSpace={isSpace}
        isEncrypted={listedRoom?.isEncrypted === true}
        titleKind={titleKind}
        isOpenToAll={listedRoom?.isOpenToAll === true}
        onClose={() => {
          setIsEditing(false)
        }}
      />
    )
  }
  // The pinned bar of several pins opens them all, each in full (Dxxx)
  if (isShowingPins) {
    return (
      <DetailPage data-testid="info-panel" header={null} isInScroller>
        <PinnedView
          roomId={roomId}
          onShown={isPaneAlone ? onClose : () => undefined}
          onBack={() => {
            setIsShowingPins(false)
          }}
        />
      </DetailPage>
    )
  }
  // The Search tile turns the panel into the search of the room (D-search):
  // arrow back, field, results
  if (isSearching) {
    return (
      <DetailPage data-testid="info-panel" header={null} isInScroller>
        <RoomSearch
          roomId={roomId}
          onShown={onClose}
          onBack={() => {
            setIsSearching(false)
          }}
        />
      </DetailPage>
    )
  }
  // Between two people, no list of the two (D161)
  const tabs = isDirect
    ? INFO_TABS.filter(each => each !== 'members')
    : INFO_TABS
  const shownTab = tabs.includes(tab) ? tab : 'media'
  const leaveRow = (
    <RoomSettings
      info={info}
      titleKind={titleKind}
      isOpenToAll={listedRoom?.isOpenToAll === true}
    />
  )

  return (
    <DetailPage data-testid="info-panel" header={header} isInScroller>
      {/* The grey of the frame behind the white tiles (Flutter mockup) */}
      <DetailHero>
        {isPhotoLarge && largePhoto ? (
          <HeroPhoto
            src={largePhoto}
            label={t('info.photoSmall')}
            onClick={() => {
              setIsPhotoLarge(false)
            }}
          >
            <HeroName name={info.name} component="h2" color="inherit" />
            <Typography variant="body1" color="inherit">
              {isDirect
                ? lastActive
                : t('info.members', { smart_count: info.memberCount })}
            </Typography>
          </HeroPhoto>
        ) : (
          <Stack align="center" gap={1} paddingX={2}>
            {info.avatarUrl && !assistant.isRoom(info.roomId) ? (
              <PhotoButton
                label={t('info.photoLarge')}
                onClick={() => {
                  setIsPhotoLarge(true)
                }}
              >
                <PersonAvatar
                  name={info.name}
                  mxcUrl={info.avatarUrl}
                  size={112}
                  inButton
                  presenceOf={contact?.userId}
                />
              </PhotoButton>
            ) : (
              <PersonAvatar
                name={info.name}
                mxcUrl={info.avatarUrl}
                size={112}
                isAssistant={assistant.isRoom(info.roomId)}
                presenceOf={contact?.userId}
              />
            )}
            <Stack align="center" textAlign="center">
              <HeroName name={info.name} component="h2" />
              {/* Between two people, when they were last active; else the count */}
              {isDirect ? (
                lastActive ? (
                  <Typography variant="body1" color="text.secondary">
                    {lastActive}
                  </Typography>
                ) : null
              ) : (
                <Typography variant="body1" color="text.secondary">
                  {t('info.members', { smart_count: info.memberCount })}
                </Typography>
              )}
            </Stack>
          </Stack>
        )}
        <PanelTiles>
          {/* Beside the conversation (D103, D220: from 769 px), « Message »
              has nothing to open; only a pane shown alone offers it. A space
              is no conversation (D170): no Message, no Video */}
          {isSide || !isPaneAlone || isSpace ? null : (
            <PanelTile
              data-testid="info-message"
              icon={<Icon icon={ChatBubble} />}
              label={t('info.message')}
              onClick={() => {
                onClose()
                focusLater('[data-testid="composer-input"]')
              }}
            />
          )}
          {/* The assistant takes no call; the header of the room opens the
              screen before it, `?call=start` asks for it (D91) */}
          {assistant.isRoom(info.roomId) || isSpace ? null : (
            <PanelTile
              data-testid="info-video"
              icon={<Icon icon={Videocam} />}
              label={t('info.video')}
              onClick={() => {
                setSearchParams(
                  params => {
                    params.set('call', 'start')
                    return params
                  },
                  { replace: true }
                )
              }}
            />
          )}
          <PanelTile
            data-testid="info-search"
            icon={<Icon icon={Magnifier} />}
            label={t('info.search')}
            onClick={() => {
              setIsSearching(true)
            }}
          />
          <PanelTile
            data-testid="info-more"
            icon={<Icon icon={MoreVert} />}
            label={t('info.moreTile')}
            hasMenu
            onClick={setMoreMenu}
          />
        </PanelTiles>
        {isDirect && contact ? (
          <>
            <ContactCard userId={contact.userId} person={person ?? null}>
              <ShareContactAction userId={contact.userId} name={info.name} />
              <BlockAction
                data-testid="block-user"
                userId={contact.userId}
                name={info.name}
                onFailed={setBlockProblem}
              />
            </ContactCard>
            <SharedChats userId={contact.userId} />
            {permissions?.canEncrypt ? (
              <PanelSurface>
                <Stack paddingY={1.75}>
                  <ToggleRow
                    icon={<Icon icon={Key} />}
                    label={t('create.encrypted')}
                    help={t('info.encryptedDirectHelp')}
                    checked={listedRoom?.isEncrypted === true}
                    disabled={
                      listedRoom?.isEncrypted === true || encryptRoom.isPending
                    }
                    data-testid="info-encrypted"
                    onChange={() => {
                      encryptRoom.mutate()
                    }}
                  />
                </Stack>
              </PanelSurface>
            ) : null}
            {blockProblem ? (
              <Stack paddingX={2}>
                <Alert
                  severity="error"
                  role="alert"
                  onClose={() => {
                    setBlockProblem(null)
                  }}
                >
                  {blockProblem}
                </Alert>
              </Stack>
            ) : null}
          </>
        ) : (
          <PanelCard
            sections={[
              {
                title: t('info.description'),
                content: (
                  <ClampedText
                    // An empty topic says so, as an absent one
                    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
                    text={info.description || t('info.noDescription')}
                    readMoreLabel={t('info.readMore')}
                  />
                )
              },
              // A link that opens the room in Chat by its address, or its
              // preview to join it; never the bare #address (D517)
              ...(shareLink
                ? [
                    {
                      title: t('info.shareLink'),
                      content: (
                        <span data-testid="share-link">{shareLink}</span>
                      ),
                      action: (
                        <CopyAction
                          isCopied={isCopied}
                          testId="link"
                          onCopy={() => {
                            void copy(shareLink)
                          }}
                        />
                      )
                    }
                  ]
                : []),
              // Beside the description, as Telegram (D350; D112, D178)
              ...(publicLink.link
                ? [
                    {
                      title: t('info.publicLink'),
                      // Text, as the share link: it wraps rather than overflow
                      content: (
                        <span data-testid="page-link">{publicLink.link}</span>
                      ),
                      action: (
                        <CopyAction
                          isCopied={publicLink.isCopied}
                          testId="page-link"
                          onCopy={publicLink.copy}
                        />
                      )
                    }
                  ]
                : [])
            ]}
          >
            {leaveRow}
          </PanelCard>
        )}
        <PinnedMessages roomId={roomId} onShown={onClose} />
        {isSpace ? <SpaceChannels spaceId={roomId} /> : null}
      </DetailHero>
      {/* Tabs and their content on the paper, apart from the info above (D-Swann #19) */}
      <DetailSurface data-testid="info-tabs-surface">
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
      </DetailSurface>
      <PageSettings roomId={roomId} />
      {/* « Copied », said: the name of the button changes unheard */}
      <LiveStatus text={isCopied ? t('info.copied') : ''} />
      <Menu
        anchorEl={moreMenu}
        open={moreMenu !== null}
        onClose={() => {
          setMoreMenu(null)
        }}
      >
        <Stack paddingX={2} paddingY={0.5}>
          <Typography variant="caption" color="text.secondary">
            {t('info.notifications')}
          </Typography>
        </Stack>
        {NOTIFICATION_LEVELS.map(level => (
          <MenuItem
            key={level}
            data-testid={`level-${level}`}
            disabled={setLevel.isPending}
            // One choice of three: said checked, not only drawn selected
            role="menuitemradio"
            aria-checked={level === info.notificationLevel}
            selected={level === info.notificationLevel}
            onClick={() => {
              setMoreMenu(null)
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
        <Divider />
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
              setIsFailure(!done)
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
        {/* The page of the room for people without an account (D112) */}
        {publicLink.link ? (
          <MenuItem
            data-testid="info-public-link"
            onClick={() => {
              setMoreMenu(null)
              publicLink.copy()
            }}
          >
            <ListItemIcon>
              <Icon icon={Link} />
            </ListItemIcon>
            <ListItemText
              primary={
                publicLink.isCopied ? t('info.copied') : t('info.publicLink')
              }
            />
          </MenuItem>
        ) : null}
        {canInvite ? (
          <MenuItem
            data-testid="invite-assistant"
            disabled={inviteAssistant.isPending}
            onClick={() => {
              setMoreMenu(null)
              inviteAssistant.mutate()
            }}
          >
            <ListItemIcon>
              <Icon icon={Assistant} />
            </ListItemIcon>
            <ListItemText primary={t('assistant.invite')} />
          </MenuItem>
        ) : null}
        {contactEmail ? (
          <MenuItem
            data-testid="info-email"
            onClick={() => {
              setMoreMenu(null)
              composeMail(contactEmail)
            }}
          >
            <ListItemIcon>
              <Icon icon={Email} />
            </ListItemIcon>
            <ListItemText primary={t('profile.sendEmail')} />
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
                setIsFailure(!result.ok)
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
        // Time to read it, closed at will; an error stays (WCAG 2.2.1)
        autoHideDuration={isFailure ? null : 10_000}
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
      />
    </DetailPage>
  )
}

/** The copy button of a link of the card; its icon pops in at each change. */
function CopyAction({
  isCopied,
  testId,
  onCopy
}: {
  isCopied: boolean
  /** `<testId>-copy`, then `<testId>-copied`. */
  testId: string
  onCopy: () => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <IconAction
      size="small"
      label={isCopied ? t('info.copied') : t('info.copy')}
      onClick={onCopy}
    >
      <Arriving
        key={String(isCopied)}
        isInline
        from="scale(0.9)"
        ms={150}
        data-testid={isCopied ? `${testId}-copied` : `${testId}-copy`}
      >
        <Icon icon={isCopied ? Check : Copy} />
      </Arriving>
    </IconAction>
  )
}
