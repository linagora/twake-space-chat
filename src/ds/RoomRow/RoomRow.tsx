import { type ReactElement, type ReactNode } from 'react'

import { Icon, Image, Pin, Key, Lightbulb, Videos } from '@linagora/twake-icons'
import {
  Box,
  Checkbox,
  ListItemButton,
  Typography,
  useTheme
} from '@linagora/twake-mui'

import { AssistantMark } from '@/ds/AssistantMark/AssistantMark'
import { Highlight } from '@/ds/Highlight/Highlight'
import { IconAction } from '@/ds/IconAction/IconAction'
import { InlineMarkdown } from '@/ds/InlineMarkdown/InlineMarkdown'
import { firstPreviewLine } from '@/ds/InlineMarkdown/parseInlineMarkdown'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { ReadTicks } from '@/ds/ReadTicks/ReadTicks'
import { SxClasses, type ClassOf } from '@/ds/SxClasses'
import { capitalisedName } from '@/ds/capitalisedName'
import {
  Campaign,
  ExpandMore,
  GroupsFilled,
  Mic,
  PublicFilled,
  Thread,
  VolumeOff,
  WorkspacesFilled
} from '@/ds/icons'
import { CHEVRON_TURN } from '@/ds/motion'
import { rem } from '@/ds/rem'
import { tabularNums } from '@/ds/text'

import {
  AVATAR_SIZE,
  BESIDE_CHEVRON_ROOM,
  buttonSx,
  kindBadgeSx,
  LOOK,
  menuSx,
  nameSx,
  previewSx,
  rowSx,
  timeSx
} from './rowLooks'

export type RoomKindBadge =
  'space' | 'channel' | 'public' | 'broadcast' | 'voice' | 'forum'

const STATUS_ICON_SIZE = 12

const KIND_ICONS = {
  space: WorkspacesFilled,
  channel: GroupsFilled,
  public: PublicFilled,
  broadcast: Campaign,
  voice: Mic,
  forum: Lightbulb
} satisfies Record<RoomKindBadge, unknown>

export interface RoomRowProps {
  name: string
  query?: string
  previewQuery?: string
  avatar?: ReactNode
  isDense?: boolean
  time?: string
  sender?: string
  preview?: string
  isPreviewPlain?: boolean
  media?: 'image' | 'video'
  tick?: { isRead: boolean; label: string }
  mutedLabel?: string
  pinnedLabel?: string
  encryptedLabel?: string
  assistantLabel?: string
  nameMark?: ReactNode
  unreadCount: number
  hasMention: boolean
  threadLabel?: string
  isMarkedUnread?: boolean
  isSelected: boolean
  onOpen: () => void
  isBusy?: boolean
  unreadLabel: string
  menu?: ReactNode
  action?: ReactNode
  kind?: RoomKindBadge
  depth?: number
  expander?: { isOpen: boolean; label: string; onToggle: () => void }
  detail?: string
  draft?: { label: string; text: string }
  summary?: { text: string; unread?: string; mention?: string }
  isNameBold?: boolean
  optionId?: string
  participants?: ReactNode
  isPressed?: boolean
  selection?: { isChecked: boolean }
  onSelect?: (isRange: boolean) => void
  selectId?: string
  'data-testid'?: string
}

export const LEVEL_INDENT = 3
const THREAD_ICON_ROOM = 3
const DENSE_AVATAR_SIZE = { top: 32, child: 24 }

export const roomAvatarSize = (depth: number, isDense: boolean): number => {
  const sizes = isDense ? DENSE_AVATAR_SIZE : AVATAR_SIZE
  return depth > 0 ? sizes.child : sizes.top
}

export const roomRowHeight = (depth: number, isDense: boolean): number =>
  depth > 0 || isDense ? 44 : 56

const BADGE_TONES = {
  muted: {
    color: 'text.primary',
    backgroundColor: 'action.disabledBackground'
  },
  alert: { color: 'error.contrastText', backgroundColor: 'error.main' },
  primary: { color: 'primary.contrastText', backgroundColor: 'primary.main' }
} as const

const badgeTone = (
  isMuted: boolean,
  isAlert: boolean
): keyof typeof BADGE_TONES =>
  isMuted ? 'muted' : isAlert ? 'alert' : 'primary'

const BADGE_SHAPES = {
  pill: {
    minWidth: rem(16),
    height: rem(16),
    px: 0.5,
    borderRadius: 8,
    fontSize: rem(10),
    fontWeight: 500,
    ...tabularNums
  },
  dot: { width: 8, height: 8, borderRadius: '50%' }
} as const

const LARGE_BADGE_SHAPES = {
  pill: {
    minWidth: rem(20),
    height: rem(20),
    px: 0.75,
    borderRadius: 10,
    fontSize: rem(12),
    fontWeight: 500
  },
  dot: { width: 10, height: 10, borderRadius: '50%' }
} as const

export function UnreadBadge({
  count,
  hasMention,
  isAlert = hasMention,
  isMuted = false,
  isDot = false,
  isLarge = false,
  label,
  'data-testid': testId
}: {
  count: number
  hasMention: boolean
  isAlert?: boolean
  isMuted?: boolean
  isDot?: boolean
  isLarge?: boolean
  label: string
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      component="span"
      role="img"
      aria-label={label}
      data-testid={testId}
      data-gives-way
      sx={{
        ...BADGE_TONES[badgeTone(isMuted, isAlert)],
        ...(isLarge ? LARGE_BADGE_SHAPES : BADGE_SHAPES)[
          isDot ? 'dot' : 'pill'
        ],
        flexShrink: 0,
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        lineHeight: 1
      }}
    >
      {isDot ? null : hasMention ? '@' : count > 99 ? '99+' : count}
    </Box>
  )
}

export function UnreadMarks({
  threadLabel,
  'data-testid': testId,
  ...badge
}: Parameters<typeof UnreadBadge>[0] & {
  threadLabel?: string
}): ReactElement {
  const { count, hasMention, isDot, isMuted, isLarge } = badge
  const size = rem(isLarge ? 20 : 16)
  const mark =
    count > 0 || hasMention || isDot ? (
      <UnreadBadge {...badge} data-testid={testId} />
    ) : null
  if (!threadLabel) return <>{mark}</>
  return (
    <Box
      component="span"
      data-gives-way
      sx={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        flexShrink: 0
      }}
    >
      <Box
        component="span"
        role="img"
        aria-label={threadLabel}
        sx={{
          color: isMuted ? 'text.secondary' : 'primary.main',
          display: 'inline-flex',
          '& svg': { width: size, height: size }
        }}
      >
        <Icon icon={Thread} />
      </Box>
      {mark}
    </Box>
  )
}

function DraftLine({
  label,
  text
}: {
  label: string
  text: string
}): ReactElement {
  const palette = useTheme().vars.palette
  return (
    <Typography
      variant="caption"
      component="div"
      noWrap
      data-testid="room-row-draft"
      sx={{ color: palette.text.secondary }}
    >
      <Box component="span" sx={{ color: palette.error.main, fontWeight: 500 }}>
        {label}
      </Box>{' '}
      <span>{text}</span>
    </Typography>
  )
}

function SummaryLine({
  text,
  unread,
  mention,
  fontSize
}: {
  text: string
  unread?: string
  mention?: string
  fontSize: ReturnType<typeof rem>
}): ReactElement {
  const palette = useTheme().vars.palette
  return (
    <Typography
      variant="caption"
      component="div"
      data-testid="space-summary"
      sx={{
        display: 'flex',
        whiteSpace: 'nowrap',
        fontWeight: 500,
        fontSize,
        color: palette.text.secondary
      }}
    >
      <Box
        component="span"
        sx={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}
      >
        {text}
      </Box>
      {unread ? (
        <Box component="span" sx={{ flexShrink: 0, whiteSpace: 'pre' }}>
          {' · '}
          <Box component="span" sx={{ color: palette.primary.main }}>
            {unread}
          </Box>
        </Box>
      ) : null}
      {mention ? (
        <Box component="span" sx={{ flexShrink: 0, whiteSpace: 'pre' }}>
          {' · '}
          <Box
            component="span"
            role="img"
            aria-label={mention}
            sx={{ color: palette.error.main }}
          >
            @
          </Box>
        </Box>
      ) : null}
    </Typography>
  )
}

const KIND_ICON_SIZE: Record<number, number> = { 20: 14, 16: 12, 14: 9 }

const kindBadgeSize = (depth: number, isDense: boolean): number =>
  roomAvatarSize(depth, isDense) >= AVATAR_SIZE.top ? 20 : isDense ? 16 : 14

function KindBadge({
  kind,
  size,
  className
}: {
  kind: RoomKindBadge
  size: number
  className: string
}): ReactElement {
  return (
    <div
      aria-hidden
      data-testid="room-kind-badge"
      data-kind={kind}
      className={className}
    >
      <Icon icon={KIND_ICONS[kind]} size={KIND_ICON_SIZE[size]} />
    </div>
  )
}

const textClass = (
  variant: 'body2' | 'caption',
  ...classes: (string | undefined)[]
): string =>
  ['MuiTypography-root', `MuiTypography-${variant}`, ...classes]
    .filter(Boolean)
    .join(' ')

export function RoomRow(props: RoomRowProps): ReactElement {
  return <SxClasses>{classOf => drawRow(props, classOf)}</SxClasses>
}

function drawRow(
  {
    name,
    query = '',
    previewQuery,
    avatar,
    isDense = false,
    time,
    sender,
    preview,
    isPreviewPlain,
    media,
    tick,
    mutedLabel,
    pinnedLabel,
    encryptedLabel,
    assistantLabel,
    nameMark,
    unreadCount,
    hasMention,
    threadLabel,
    isMarkedUnread = false,
    isSelected,
    onOpen,
    isBusy,
    unreadLabel,
    menu,
    action,
    kind,
    depth = 0,
    expander,
    detail,
    draft,
    summary,
    isNameBold = false,
    optionId,
    participants,
    isPressed,
    selection,
    onSelect,
    selectId,
    'data-testid': testId
  }: RoomRowProps,
  classOf: ClassOf
): ReactElement {
  const isBesideChevron = Boolean(expander && !expander.isOpen && !selection)
  const hasThread = threadLabel !== undefined
  const isCounted = unreadCount > 0 || hasMention
  const isDot = isMarkedUnread && !isCounted && !hasThread
  const isUnread = isCounted || hasThread || isDot
  const besideRoom =
    BESIDE_CHEVRON_ROOM + (hasThread && isCounted ? THREAD_ICON_ROOM : 0)
  const detailSize = isDense ? 11 : 13
  const badge = isUnread ? (
    <UnreadMarks
      threadLabel={threadLabel}
      count={unreadCount}
      hasMention={hasMention}
      isMuted={Boolean(mutedLabel)}
      isDot={isDot}
      isLarge={!isDense}
      label={unreadLabel}
      data-testid={isDot ? 'unread-dot' : 'unread-badge'}
    />
  ) : null
  const firstLine = preview
    ? isPreviewPlain
      ? preview
      : firstPreviewLine(preview)
    : ''
  const hasDetails =
    Boolean(detail ?? draft ?? summary ?? sender ?? preview) ||
    Boolean(participants)
  const hasNote = Boolean(detail) || Boolean(draft)

  const row = (
    <ListItemButton
      selected={isSelected}
      onClick={event => {
        if (isBusy) return
        if (onSelect && (selection || event.metaKey || event.ctrlKey)) {
          onSelect(event.shiftKey)
        } else onOpen()
      }}
      data-testid={testId}
      data-select-id={selectId}
      {...(optionId
        ? {
            id: optionId,
            role: 'option',
            'aria-selected': isSelected,
            tabIndex: -1
          }
        : selection
          ? { role: 'checkbox', 'aria-checked': selection.isChecked }
          : { 'aria-current': isSelected ? 'page' : undefined })}
      aria-pressed={selection ? undefined : isPressed}
      aria-busy={isBusy}
      className={classOf(
        buttonSx(
          2 + depth * LEVEL_INDENT,
          isBesideChevron && isUnread
            ? besideRoom
            : expander && !selection
              ? 6
              : 2,
          isDense || depth > 0 ? 36 : 48
        )
      )}
    >
      <div data-testid="room-avatar" className={classOf(LOOK.avatar)}>
        {avatar ?? (
          <NameAvatar size={roomAvatarSize(depth, isDense)} name={name} />
        )}
        {kind ? (
          <KindBadge
            kind={kind}
            size={kindBadgeSize(depth, isDense)}
            className={classOf(kindBadgeSx(kindBadgeSize(depth, isDense)))}
          />
        ) : null}
      </div>
      <div data-row-text className={classOf(LOOK.text)}>
        <div className={classOf(LOOK.firstLine)}>
          <div
            data-testid="room-name"
            dir="auto"
            className={textClass(
              'body2',
              capitalisedName(name),
              classOf(nameSx(isNameBold, !hasDetails))
            )}
          >
            <Highlight text={name} query={query} />
          </div>
          {nameMark}
          {assistantLabel ? (
            <AssistantMark
              label={assistantLabel}
              size={STATUS_ICON_SIZE}
              data-testid="room-assistant"
            />
          ) : null}
          {encryptedLabel ? (
            <span
              role="img"
              aria-label={encryptedLabel}
              data-testid="room-encrypted"
              className={classOf(LOOK.mark)}
            >
              <Icon icon={Key} size={STATUS_ICON_SIZE} />
            </span>
          ) : null}
          {pinnedLabel ? (
            <span
              role="img"
              aria-label={pinnedLabel}
              data-testid="room-pinned"
              className={classOf(LOOK.activeMark)}
            >
              <Icon icon={Pin} size={STATUS_ICON_SIZE} />
            </span>
          ) : null}
          {mutedLabel ? (
            <span
              role="img"
              aria-label={mutedLabel}
              data-testid="room-muted"
              className={classOf(LOOK.activeMark)}
            >
              <VolumeOff
                width={STATUS_ICON_SIZE}
                height={STATUS_ICON_SIZE}
                fill="currentColor"
                aria-hidden
              />
            </span>
          ) : null}
          {time && !isUnread ? (
            <span
              data-testid="room-time"
              data-gives-way
              className={textClass('caption', classOf(timeSx(detailSize)))}
            >
              {time}
            </span>
          ) : null}
        </div>
        {hasDetails ? (
          <div className={classOf(LOOK.secondLine)}>
            <div className={classOf(LOOK.text)}>
              {detail ? (
                <Typography
                  variant="caption"
                  component="div"
                  color="text.secondary"
                  noWrap
                  data-testid="room-row-detail"
                  sx={{ fontStyle: 'italic', color: 'text.secondary' }}
                >
                  {detail}
                </Typography>
              ) : null}
              {draft && !detail ? <DraftLine {...draft} /> : null}
              {summary && !hasNote ? (
                <SummaryLine {...summary} fontSize={rem(detailSize)} />
              ) : null}
              {participants && !hasNote ? participants : null}
              {(sender ?? preview) && !hasNote && !participants ? (
                <div
                  className={textClass(
                    'caption',
                    sender ? capitalisedName(sender) : undefined,
                    classOf(previewSx(detailSize))
                  )}
                >
                  {sender ? (
                    <span>
                      <bdi>{sender}</bdi>
                      {preview ? ' : ' : null}
                    </span>
                  ) : null}
                  {media ? (
                    <span
                      aria-hidden
                      data-testid="room-preview-media"
                      className={classOf(LOOK.media)}
                    >
                      <Icon
                        icon={media === 'image' ? Image : Videos}
                        size={14}
                      />
                    </span>
                  ) : null}
                  {preview ? (
                    <span data-testid="room-preview">
                      {previewQuery ? (
                        <Highlight text={firstLine} query={previewQuery} />
                      ) : isPreviewPlain ? (
                        firstLine
                      ) : (
                        <InlineMarkdown text={firstLine} />
                      )}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
            {tick && !isUnread ? (
              <span data-gives-way className={classOf(LOOK.tick)}>
                <ReadTicks {...tick} />
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
      {isBesideChevron ? null : badge}
      {selection ? (
        <Box
          component="span"
          aria-hidden
          data-testid="room-row-check"
          sx={{ flexShrink: 0, display: 'inline-flex' }}
        >
          <Checkbox
            checked={selection.isChecked}
            disableRipple
            slotProps={{ input: { disabled: true } }}
            sx={{ p: 0, pointerEvents: 'none' }}
          />
        </Box>
      ) : null}
    </ListItemButton>
  )
  return (
    <li
      role={optionId ? 'presentation' : undefined}
      className={classOf(
        rowSx(
          depth === 0 && !isDense,
          roomRowHeight(depth, isDense),
          (menu ? 1 : 0) + (action ? 1 : 0),
          isBesideChevron,
          besideRoom
        )
      )}
    >
      {row}
      {(menu || action) && !selection ? (
        <div data-row-menu className={classOf(menuSx(expander ? 52 : 20))}>
          {action ? (
            <div className={classOf(LOOK.contents)} data-row-action>
              {action}
            </div>
          ) : null}
          <div className={classOf(LOOK.contents)} data-row-more>
            {menu}
          </div>
        </div>
      ) : null}
      {expander && !selection ? (
        <SpaceChevron
          expander={expander}
          badge={isBesideChevron ? badge : null}
        />
      ) : null}
    </li>
  )
}

function SpaceChevron({
  expander,
  badge
}: {
  expander: NonNullable<RoomRowProps['expander']>
  badge: ReactNode
}): ReactElement {
  return (
    <Box
      data-beside-chevron
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.25,
        position: 'absolute',
        right: 16,
        top: '50%',
        transform: 'translateY(-50%)'
      }}
    >
      {badge}
      <IconAction
        size="small"
        label={expander.label}
        aria-expanded={expander.isOpen}
        data-testid="room-row-expander"
        onClick={expander.onToggle}
        sx={{
          color: 'text.primary',
          ...CHEVRON_TURN
        }}
      >
        <ExpandMore
          width={20}
          height={20}
          fill="currentColor"
          aria-hidden
          style={{
            transform: expander.isOpen ? 'rotate(180deg)' : undefined
          }}
        />
      </IconAction>
    </Box>
  )
}
