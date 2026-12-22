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

function focusLater(selector: string): void {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(selector)?.focus()
  })
}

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
  startsSearching?: boolean
  startsWithPins?: boolean
  initialTab?: InfoTab
  onClose: () => void
}): ReactElement | null {
  const assistant = useIsMyAssistant()
  const { t } = useI18n()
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
  const contact = isDirect
    ? members.find(member => member.userId !== ownUserId)
    : undefined
  const { data: person } = useQuery({
    ...personQuery(app, accountKey, contact?.userId ?? ''),
    enabled: contact !== undefined,
    staleTime: 0
  })
  const contactEmail = person?.emails[0]
  const bookQuery = addressBookQuery(app, accountKey)
  const { data: addressBook = [] } = useQuery({
    ...bookQuery,
    enabled: contact !== undefined && bookQuery.enabled
  })
  const contactEntry = addressBook.find(
    entry => entry.userId === contact?.userId
  )
  const contactId = contactEntry?.contactId
  const isReadOnly = useIsReadOnly(roomId)
  const canEditContact =
    contact !== undefined &&
    (contactId !== undefined
      ? app.contacts.updateContact !== null
      : app.contacts.addContact !== null)
  const [blockProblem, setBlockProblem] = useState<string | null>(null)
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
  const showConversation = (): void => {
    onClose()
    focusLater(
      isSide
        ? '[data-testid="info-toggle"]'
        : '[data-testid="pane-title-button"]'
    )
  }

  const info =
    view?.info && contactId !== undefined && contactEntry?.displayName
      ? { ...view.info, name: contactEntry.displayName }
      : view?.info
  const shareLink =
    info && !isDirect ? shareLinkOf(window.location.origin, info) : null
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
  if (!info) {
    return (
      <DetailPage data-testid="info-panel" header={header} isInScroller>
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
  if (isShowingPins) {
    return (
      <PinnedView
        roomId={roomId}
        onShown={isPaneAlone ? onClose : () => undefined}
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
      <DetailHero>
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
                    // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
                    text={info.description || t('info.noDescription')}
                    readMoreLabel={t('info.readMore')}
                  />
                )
              },
              ...(shareLink
                ? [
                    {
                      title: t('info.shareLink'),
                      content: (
                        <>
                          <LinkLine testId="share-link" address={shareLink} />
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

function CopyAction({
  isCopied,
  testId,
  onCopy
}: {
  isCopied: boolean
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
