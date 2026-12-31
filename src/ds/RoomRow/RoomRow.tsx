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
import { capitalisedName } from '@/ds/capitalisedName'
import { CAN_HOVER, CANNOT_HOVER } from '@/ds/hover'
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
import { skipOffScreen } from '@/ds/skipOffScreen'
import { tabularNums } from '@/ds/text'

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

const tint = (colour: string): string => `linear-gradient(${colour}, ${colour})`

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
export const ROW_PILL = {
  borderTopLeftRadius: '12px',
  borderTopRightRadius: '12px',
  borderBottomLeftRadius: '12px',
  borderBottomRightRadius: '12px'
}
const MENU_BUTTON_WIDTH = 32
const BESIDE_CHEVRON_ROOM = 9
const THREAD_ICON_ROOM = 3
const AVATAR_SIZE = { top: 48, child: 32 }
const DENSE_AVATAR_SIZE = { top: 32, child: 24 }
const CORNER = { position: 'absolute', right: -2, bottom: -2 } as const

export const ROW_LINE = { left: 32 + AVATAR_SIZE.top, right: 24 } as const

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

function KindBadge({
  kind,
  depth,
  isDense
}: {
  kind: RoomKindBadge
  depth: number
  isDense: boolean
}): ReactElement {
  const palette = useTheme().vars.palette
  const isLarge = roomAvatarSize(depth, isDense) >= AVATAR_SIZE.top
  const size = isLarge ? 20 : isDense ? 16 : 14
  const iconSize = isLarge ? 14 : isDense ? 12 : 9
  return (
    <Box
      aria-hidden
      data-testid="room-kind-badge"
      data-kind={kind}
      sx={{
        ...CORNER,
        width: size,
        height: size,
        borderRadius: '50%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'text.secondary',
        backgroundColor: 'background.paper',
        [CAN_HOVER]: {
          '.MuiListItemButton-root:hover &': {
            backgroundImage: tint(palette.action.hover)
          },
          '.MuiListItemButton-root.Mui-selected:hover &': {
            backgroundImage: tint(palette.action.focus)
          }
        },
        '.MuiListItemButton-root.Mui-selected &, .MuiListItemButton-root.Mui-focusVisible &':
          { backgroundImage: tint(palette.action.selected) }
      }}
    >
      <Icon icon={KIND_ICONS[kind]} size={iconSize} />
    </Box>
  )
}

export function RoomRow({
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
}: RoomRowProps): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  const isBesideChevron = Boolean(expander && !expander.isOpen && !selection)
  const hasThread = threadLabel !== undefined
  const isCounted = unreadCount > 0 || hasMention
  const isDot = isMarkedUnread && !isCounted && !hasThread
  const isUnread = isCounted || hasThread || isDot
  const besideRoom =
    BESIDE_CHEVRON_ROOM + (hasThread && isCounted ? THREAD_ICON_ROOM : 0)
  const detailSize = isDense ? rem(11) : rem(13)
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
      sx={{
        gap: 1,
        pl: 2 + depth * LEVEL_INDENT,
        pr:
          isBesideChevron && isUnread
            ? besideRoom
            : expander && !selection
              ? 6
              : 2,
        py: 0.5,
        minHeight: isDense ? 36 : depth > 0 ? 36 : 48,
        ...ROW_PILL,
        alignItems: 'center',
        WebkitTouchCallout: 'none',
        [CANNOT_HOVER]: { userSelect: 'none' },
        '&.Mui-selected': { backgroundColor: palette.action.selected },
        '&[aria-busy="true"]': {
          cursor: 'progress',
          opacity: theme.palette.action.disabledOpacity
        },
        [CAN_HOVER]: {
          '&.Mui-selected:hover': { backgroundColor: palette.action.focus }
        }
      }}
    >
      <Box
        data-testid="room-avatar"
        sx={{ position: 'relative', flexShrink: 0, display: 'flex' }}
      >
        {avatar ?? (
          <NameAvatar size={roomAvatarSize(depth, isDense)} name={name} />
        )}
        {kind ? (
          <KindBadge kind={kind} depth={depth} isDense={isDense} />
        ) : null}
      </Box>
      <Box data-row-text sx={{ flex: 1, minWidth: 0 }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'baseline',
            gap: 1,
            fontSize: rem(14),
            lineHeight: 1.2
          }}
        >
          <Typography
            variant="body2"
            component="div"
            noWrap
            data-testid="room-name"
            dir="auto"
            className={capitalisedName(name)}
            sx={{
              minWidth: 0,
              fontSize: rem(14),
              fontWeight: isNameBold ? 700 : 500,
              letterSpacing: '0.25px',
              color: 'text.primary',
              ...(!hasDetails && { alignSelf: 'center' })
            }}
          >
            <Highlight text={name} query={query} />
          </Typography>
          {nameMark}
          {assistantLabel ? (
            <AssistantMark
              label={assistantLabel}
              size={STATUS_ICON_SIZE}
              data-testid="room-assistant"
            />
          ) : null}
          {encryptedLabel ? (
            <Box
              component="span"
              role="img"
              aria-label={encryptedLabel}
              data-testid="room-encrypted"
              sx={{
                display: 'inline-flex',
                flexShrink: 0,
                alignSelf: 'center',
                color: 'text.secondary'
              }}
            >
              <Icon icon={Key} size={STATUS_ICON_SIZE} />
            </Box>
          ) : null}
          {pinnedLabel ? (
            <Box
              component="span"
              role="img"
              aria-label={pinnedLabel}
              data-testid="room-pinned"
              sx={{
                display: 'inline-flex',
                flexShrink: 0,
                alignSelf: 'center',
                color: 'action.active'
              }}
            >
              <Icon icon={Pin} size={STATUS_ICON_SIZE} />
            </Box>
          ) : null}
          {mutedLabel ? (
            <Box
              component="span"
              role="img"
              aria-label={mutedLabel}
              data-testid="room-muted"
              sx={{
                display: 'inline-flex',
                flexShrink: 0,
                alignSelf: 'center',
                color: 'action.active'
              }}
            >
              <VolumeOff
                width={STATUS_ICON_SIZE}
                height={STATUS_ICON_SIZE}
                fill="currentColor"
                aria-hidden
              />
            </Box>
          ) : null}
          {time && !isUnread ? (
            <Typography
              variant="caption"
              color="text.secondary"
              data-testid="room-time"
              data-gives-way
              sx={{
                flexShrink: 0,
                ml: 'auto',
                fontWeight: 500,
                color: palette.text.secondary,
                fontSize: detailSize,
                ...tabularNums
              }}
            >
              {time}
            </Typography>
          ) : null}
        </Box>
        {hasDetails ? (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 1
            }}
          >
            <Box sx={{ flex: 1, minWidth: 0 }}>
              {detail ? (
                <Typography
                  variant="caption"
                  component="div"
                  color="text.secondary"
                  noWrap
                  data-testid="room-row-detail"
                  sx={{ fontStyle: 'italic', color: palette.text.secondary }}
                >
                  {detail}
                </Typography>
              ) : null}
              {draft && !detail ? <DraftLine {...draft} /> : null}
              {summary && !hasNote ? (
                <SummaryLine {...summary} fontSize={detailSize} />
              ) : null}
              {participants && !hasNote ? participants : null}
              {(sender ?? preview) && !hasNote && !participants ? (
                <Typography
                  variant="caption"
                  component="div"
                  color="text.secondary"
                  noWrap
                  className={sender ? capitalisedName(sender) : undefined}
                  sx={{
                    fontWeight: 500,
                    color: palette.text.secondary,
                    fontSize: detailSize
                  }}
                >
                  {sender ? (
                    <span>
                      <bdi>{sender}</bdi>
                      {preview ? ' : ' : null}
                    </span>
                  ) : null}
                  {media ? (
                    <Box
                      component="span"
                      aria-hidden
                      data-testid="room-preview-media"
                      sx={{
                        display: 'inline-flex',
                        verticalAlign: 'text-bottom',
                        mr: 0.5
                      }}
                    >
                      <Icon
                        icon={media === 'image' ? Image : Videos}
                        size={14}
                      />
                    </Box>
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
                </Typography>
              ) : null}
            </Box>
            {tick && !isUnread ? (
              <Box component="span" data-gives-way sx={{ display: 'flex' }}>
                <ReadTicks {...tick} />
              </Box>
            ) : null}
          </Box>
        ) : null}
      </Box>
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
  const menuRoom = `${String(MENU_BUTTON_WIDTH * ((menu ? 1 : 0) + (action ? 1 : 0)))}px`
  return (
    <Box
      component="li"
      role={optionId ? 'presentation' : undefined}
      sx={{
        listStyle: 'none',
        position: 'relative',
        px: '8px',
        ...skipOffScreen(roomRowHeight(depth, isDense)),
        ...(depth === 0 &&
          !isDense && {
            'li + &::before': {
              content: '""',
              position: 'absolute',
              top: 0,
              ...ROW_LINE,
              borderTop: 1,
              borderColor: 'divider'
            }
          }),
        '& [data-row-menu]': { opacity: 0 },
        '& [data-row-menu]:has(:focus-visible), & [data-row-menu]:has([data-open="true"])':
          { opacity: 1, pointerEvents: 'auto' },
        '&:has([data-row-menu] :focus-visible) [data-gives-way], &:has([data-row-menu] [data-open="true"]) [data-gives-way]':
          { visibility: 'hidden' },
        '&:has([data-row-menu] :focus-visible) [data-row-text] ~ [data-gives-way], &:has([data-row-menu] [data-open="true"]) [data-row-text] ~ [data-gives-way]':
          { display: 'none' },
        '&:has([data-row-menu] :focus-visible) [data-row-text], &:has([data-row-menu] [data-open="true"]) [data-row-text]':
          { pr: menuRoom },
        [CANNOT_HOVER]: {
          '& [data-row-menu]': { opacity: 1 },
          '& [data-row-more]:not(:has([data-open="true"]))': {
            display: 'none'
          },
          '&:has([data-row-action]) [data-row-text]': {
            pr: `${String(MENU_BUTTON_WIDTH)}px`
          },
          '&:has([data-row-action]) [data-row-text] ~ [data-gives-way]': {
            mr: `${String(MENU_BUTTON_WIDTH)}px`
          },
          '&:has([data-beside-chevron] [data-gives-way]) [data-row-menu]': {
            right: `${String(besideRoom * 8 + 4)}px`
          }
        },
        [CAN_HOVER]: {
          '&:hover [data-row-menu]': { opacity: 1 },
          '&:hover:has([data-row-menu]) [data-gives-way]': {
            visibility: 'hidden'
          },
          '&:hover:has([data-row-menu]) [data-row-text] ~ [data-gives-way]': {
            display: 'none'
          },
          '&:hover:has([data-row-menu]) [data-row-text]': { pr: menuRoom },
          ...(isBesideChevron &&
            besideRoom > BESIDE_CHEVRON_ROOM && {
              '&:hover:has([data-row-menu]) .MuiListItemButton-root, &:has([data-row-menu] :focus-visible) .MuiListItemButton-root, &:has([data-row-menu] [data-open="true"]) .MuiListItemButton-root':
                { pr: BESIDE_CHEVRON_ROOM }
            })
        }
      }}
    >
      {row}
      {(menu || action) && !selection ? (
        <Box
          data-row-menu
          sx={{
            display: 'flex',
            position: 'absolute',
            right: expander ? 52 : 20,
            top: '50%',
            transform: 'translateY(-50%)'
          }}
        >
          {action ? (
            <Box sx={{ display: 'contents' }} data-row-action>
              {action}
            </Box>
          ) : null}
          <Box sx={{ display: 'contents' }} data-row-more>
            {menu}
          </Box>
        </Box>
      ) : null}
      {expander && !selection ? (
        <SpaceChevron
          expander={expander}
          badge={isBesideChevron ? badge : null}
        />
      ) : null}
    </Box>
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
