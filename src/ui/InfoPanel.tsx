import { useMutation, useQuery } from '@tanstack/react-query'
import { useState, type ReactElement } from 'react'
import { useSearchParams } from 'react-router'

import {
  Bell,
  CalendarToday,
  Check,
  Comment,
  Copy,
  Cross,
  Flag,
  Icon,
  Link,
  Previous,
  Key,
  Settings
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
  useTheme
} from '@linagora/twake-mui'

import { mayPostIn } from '@/domain/conversationView'
import { type NotificationLevel } from '@/domain/notifications'
import { shareLinkOf } from '@/domain/permalink'
import { infoKindOf } from '@/domain/room'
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
import { InviteOnlyNote, LinkLine } from '@/ds/ShareLinkParts/ShareLinkParts'
import { Stack } from '@/ds/Stack/Stack'
import { ToggleRow } from '@/ds/ToggleRow/ToggleRow'
import { HERO_AVATAR_SIZE } from '@/ds/heroAvatar'
import { NotificationsOff } from '@/ds/icons'
import { useHasChanged } from '@/ds/motion'

import { AccessLine } from './AccessLine'
import { ContactBookAction, contactNameOf } from './ContactBookAction'
import { JumpToDate } from './JumpToDate'
import { PageSettings } from './PageSettings'
import { PersonAvatar } from './PersonAvatar'
import { ContactTiles, EmailMenuItem, PersonContact } from './PersonCard'
import { PersonHero } from './PersonHero'
import { PinnedMessages } from './PinnedMessages'
import { PinnedView } from './PinnedView'
import { ReasonDialog } from './ReasonDialog'
import { RoomMembers } from './RoomMembers'
import { RoomNotificationPrefsDialog } from './RoomNotificationPrefsDialog'
import { RoomSearch } from './RoomSearch'
import { RoomSettings } from './RoomSettings'
import { SharedContent } from './SharedContent'
import { SpaceChannels } from './SpaceChannels'
import { useCall } from './calls/useCall'
import { useHasCalls } from './calls/useHasCalls'
import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { RoomEditPanel, RoomMeetings, RoomMeetingsView } from './lazyPanels'
import {
  addressBookQuery,
  chatViewQuery,
  membersQuery,
  permissionsQuery,
  personQuery,
  roomListQuery
} from './queries'
import { useIsReadOnly } from './takeOver'
import { showActionFailed, showToast } from './toasts'
import { useCopy } from './useCopy'
import { useI18n } from './useI18n'
import { useMediaUrl } from './useMediaUrl'
import { useIsMyAssistant } from './useMyBot'
import { usePublicLink } from './usePublicLink'
import { useRoomNotificationLevel } from './useRoomNotificationLevel'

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
  /** Opened by the pinned bar of several pins: their full view (D587). */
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
  const { data: view } = useQuery(chatViewQuery(app, accountKey, roomId))
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const listedRoom = rooms?.find(entry => entry.room.id === roomId)?.room
  const isSpace = listedRoom?.isSpace ?? false
  const [tab, setTab] = useState<InfoTab>(initialTab)
  const [isSearching, setIsSearching] = useState(startsSearching)
  const [isShowingPins, setIsShowingPins] = useState(startsWithPins)
  const [isShowingMeetings, setIsShowingMeetings] = useState(false)
  const { isCopied, copy } = useCopy()
  const publicLink = usePublicLink(roomId)
  const [moreMenu, setMoreMenu] = useState<HTMLElement | null>(null)
  const [dateAnchor, setDateAnchor] = useState<HTMLElement | null>(null)
  const [isReporting, setIsReporting] = useState(false)
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(false)
  const [isEditing, setIsEditing] = useState(false)
  const [isPhotoLarge, setIsPhotoLarge] = useState(false)
  const { data: permissions } = useQuery(
    permissionsQuery(app, accountKey, roomId)
  )
  const { data: members = [] } = useQuery(membersQuery(app, accountKey, roomId))
  // Same rule as the call button of the header (CallButton): starting a call
  // sends a message, so it needs the right to post; a call going on can
  // always be joined. Spaces show no tile at all, hence isLanding false.
  const call = useCall(roomId)
  const hasCalls = useHasCalls()
  const mayCall =
    mayPostIn({
      hasView: view !== null && view !== undefined,
      isLanding: false,
      replacedBy: view?.info.replacedBy ?? null,
      room: listedRoom,
      ownPowerLevel: permissions?.ownPowerLevel
    }) || (call?.peopleCount ?? 0) > 0
  const isDirect = listedRoom
    ? listedRoom.kind === 'direct'
    : view?.info.directUserId !== undefined
  // Between two people, the other one is the contact of the page
  const contact = isDirect
    ? members.find(member => member.userId !== ownUserId)
    : undefined
  // The e-mail ToM knows of that contact: a tile writes to it (D65). Read
  // again at each opening: the contact may have shared it since (#449)
  const { data: person } = useQuery({
    ...personQuery(app, accountKey, contact?.userId ?? ''),
    enabled: contact !== undefined,
    staleTime: 0
  })
  const contactEmail = person?.emails[0]
  // A person of the address book of the user is renamed there (ToM keeps
  // the name only: the e-mail and phone are theirs). Read for a direct room
  // only: the whole book is the slowest request of ToM (#1362)
  const bookQuery = addressBookQuery(app, accountKey)
  const { data: addressBook = [] } = useQuery({
    ...bookQuery,
    enabled: contact !== undefined && bookQuery.enabled
  })
  const contactEntry = addressBook.find(
    entry => entry.userId === contact?.userId
  )
  const contactId = contactEntry?.contactId
  // A supervised bot account edits nothing before « Take over » (D946)
  const isReadOnly = useIsReadOnly(roomId)
  const canEditContact =
    contact !== undefined &&
    (contactId !== undefined
      ? app.contacts.updateContact !== null
      : app.contacts.addContact !== null)
  const [blockProblem, setBlockProblem] = useState<string | null>(null)
  // The owner of a group in the clear invites their assistant (D27, D367),
  // as from the header; elsewhere the header asks first (D128, D203)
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
  const notifications = useRoomNotificationLevel(
    roomId,
    view?.info.notificationLevel
  )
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
  // Every room but a direct one: by its alias, else by its id (D749)
  const shareLink =
    info && !isDirect ? shareLinkOf(window.location.origin, info) : null
  // A press on the picture shows it across the pane (Telegram mockup)
  const largePhoto = useMediaUrl(
    isPhotoLarge ? (info?.avatarUrl ?? null) : null,
    640
  )
  const titleKind = infoKindOf(listedRoom, isDirect)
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
          !isReadOnly &&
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
  // The pinned bar of several pins opens them all, each in full (D587)
  if (isShowingPins) {
    return (
      <PinnedView
        roomId={roomId}
        onShown={isPaneAlone ? onClose : () => undefined}
        // Opened by « See all » of the banner, the user never saw the
        // Group info: back closes the pane, back to the conversation
        onBack={
          startsWithPins
            ? onClose
            : () => {
                setIsShowingPins(false)
              }
        }
      />
    )
  }
  // « See all » of the meetings: a view of the pane, as the pins
  if (isShowingMeetings) {
    return (
      <RoomMeetingsView
        roomId={roomId}
        onBack={() => {
          setIsShowingMeetings(false)
        }}
      />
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
        {/* Between two people, the card of the other one (one person
            card, Clément, 2026-11-09); else the room and its member count */}
        {isDirect ? (
          <PersonHero
            userId={contact?.userId ?? null}
            name={info.name}
            avatarUrl={info.avatarUrl}
            isBot={contact?.isBot ?? false}
            component="h2"
            isInDetailHero
          />
        ) : isPhotoLarge && largePhoto ? (
          <HeroPhoto
            src={largePhoto}
            label={t('info.photoSmall')}
            onClick={() => {
              setIsPhotoLarge(false)
            }}
          >
            <HeroName name={info.name} component="h2" color="inherit" />
            <Typography variant="body1" color="inherit">
              {t('info.members', { smart_count: info.memberCount })}
            </Typography>
            <AccessLine
              roomId={info.roomId}
              isHidden={isSpace}
              color="inherit"
            />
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
                  size={HERO_AVATAR_SIZE}
                  inButton
                />
              </PhotoButton>
            ) : (
              <PersonAvatar
                name={info.name}
                mxcUrl={info.avatarUrl}
                size={HERO_AVATAR_SIZE}
                isAssistant={assistant.isRoom(info.roomId)}
              />
            )}
            <Stack align="center" textAlign="center">
              <HeroName name={info.name} component="h2" />
              <Typography variant="body1" color="text.secondary">
                {t('info.members', { smart_count: info.memberCount })}
              </Typography>
              <AccessLine roomId={info.roomId} isHidden={isSpace} />
            </Stack>
          </Stack>
        )}
        {/* Beside the conversation (D103, D220: from 769 px), « Message »
            has nothing to open; only a pane shown alone offers it. A space
            is no conversation (D170): no Message, no Video. The assistant
            takes no call; the header of the room opens the screen before
            it, `?call=start` asks for it (D91) */}
        <ContactTiles
          idPrefix={isDirect ? 'profile' : 'info'}
          onMessage={
            isSide || !isPaneAlone || isSpace
              ? undefined
              : () => {
                  onClose()
                  focusLater('[data-testid="composer-input"]')
                }
          }
          onVideo={
            assistant.isRoom(info.roomId) || isSpace || !mayCall || !hasCalls
              ? undefined
              : () => {
                  setSearchParams(
                    params => {
                      params.set('call', 'start')
                      return params
                    },
                    { replace: true }
                  )
                }
          }
          onSearch={() => {
            setIsSearching(true)
          }}
          onMore={setMoreMenu}
        />
        {isDirect && contact ? (
          <>
            <PersonContact
              userId={contact.userId}
              name={info.name}
              person={person ?? null}
              blockTestId="block-user"
              onFailed={setBlockProblem}
              contactAction={
                assistant.isRoom(info.roomId) ? undefined : (
                  <ContactBookAction
                    userId={contact.userId}
                    name={contactNameOf({ peer: contact, view })}
                    onFailed={error => {
                      setBlockProblem(
                        t('chat.actionFailed', {
                          reason: describeError(t, error)
                        })
                      )
                    }}
                  />
                )
              }
            />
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
              // A link that opens the room in Chat by its address or its id,
              // or its preview to join it; never the bare #address (D517, D749)
              ...(shareLink
                ? [
                    {
                      title: t('info.shareLink'),
                      content: (
                        <>
                          <LinkLine testId="share-link" address={shareLink} />
                          {/* The link alone lets nobody in (D749) */}
                          {info.isInviteOnly ? (
                            <InviteOnlyNote
                              label={t('info.shareLinkInviteOnly')}
                            />
                          ) : null}
                        </>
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
                      content: (
                        <LinkLine
                          testId="page-link"
                          address={publicLink.link}
                        />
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
        {isSpace ? null : (
          <RoomMeetings
            roomId={roomId}
            onSeeAll={() => {
              setIsShowingMeetings(true)
            }}
          />
        )}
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
              isBroadcast={listedRoom?.kind === 'broadcast'}
            />
          ) : (
            <SharedContent roomId={roomId} tab={shownTab} />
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
            disabled={notifications.isSaving}
            // One choice of three: said checked, not only drawn selected
            role="menuitemradio"
            aria-checked={level === notifications.level}
            selected={level === notifications.level}
            onClick={() => {
              setMoreMenu(null)
              notifications.choose(level)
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
        {/* Beside the levels, as Slack: follow every thread, badge every message */}
        <MenuItem
          data-testid="room-advanced-settings"
          onClick={() => {
            setMoreMenu(null)
            setIsAdvancedOpen(true)
          }}
        >
          <ListItemIcon>
            <Icon icon={Settings} />
          </ListItemIcon>
          <ListItemText primary={t('info.advancedSettings')} />
        </MenuItem>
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
            void copy(shareLinkOf(window.location.origin, info)).then(done => {
              showToast({
                message: done ? t('info.linkCopied') : t('info.linkRefused'),
                isError: !done,
                testId: 'room-report-notice'
              })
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
        {contactEmail ? (
          <EmailMenuItem
            email={contactEmail}
            onDone={() => {
              setMoreMenu(null)
            }}
          />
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
          data-testid="report-room-dialog"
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
                if (result.ok)
                  showToast({
                    message: t('info.reported'),
                    testId: 'room-report-notice'
                  })
                else showActionFailed(t, result.error, 'room-report-notice')
                return result
              })
          }}
        />
      ) : null}
      {isAdvancedOpen ? (
        <RoomNotificationPrefsDialog
          roomId={roomId}
          level={notifications.level}
          onChooseLevel={notifications.choose}
          onClose={() => {
            setIsAdvancedOpen(false)
          }}
        />
      ) : null}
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

/** The copy button of a link of the card; its icon pops in at each change, never when the card is drawn (D34). */
function CopyAction({
  isCopied,
  testId,
  onCopy
}: {
  isCopied: boolean
  /** `<testId>-copy`, then `<testId>-copied`; the button `<testId>-copy-button`. */
  testId: 'link' | 'page-link'
  onCopy: () => void
}): ReactElement {
  const { t } = useI18n()
  const hasChanged = useHasChanged(isCopied)
  return (
    <IconAction
      size="small"
      data-testid={`${testId}-copy-button`}
      label={isCopied ? t('info.copied') : t('info.copy')}
      onClick={onCopy}
    >
      <Arriving
        key={String(isCopied)}
        isInline
        from="scale(0.9)"
        ms={hasChanged ? 150 : 0}
        data-testid={isCopied ? `${testId}-copied` : `${testId}-copy`}
      >
        <Icon icon={isCopied ? Check : Copy} />
      </Arriving>
    </IconAction>
  )
}
