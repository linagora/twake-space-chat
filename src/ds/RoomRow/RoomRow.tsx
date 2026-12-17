// Local design system: a conversation in a list, as the Flutter Twake Chat
// draws it: avatar, name and time, then who wrote last and what, with the
// ticks of the last message of the user under the time. The unread count
// sits at the right end of the row, centred on its height; the time is
// hidden while it shows (D608). The kind of the room stays on the corner of
// the avatar.
// Candidate for twake-ui.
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

/** A direct conversation has none: its avatar is the person (Figma). */
export type RoomKindBadge =
  'space' | 'channel' | 'public' | 'broadcast' | 'voice' | 'forum'

// Twake UI library icon size for status marks (Swann V4: not predominant)
const STATUS_ICON_SIZE = 12

const KIND_ICONS = {
  space: WorkspacesFilled,
  channel: GroupsFilled,
  public: PublicFilled,
  broadcast: Campaign,
  voice: Mic,
  forum: Lightbulb
} satisfies Record<RoomKindBadge, unknown>

/** A flat layer of one colour, to lay a translucent tint over a fill. */
const tint = (colour: string): string => `linear-gradient(${colour}, ${colour})`

export interface RoomRowProps {
  name: string
  /** The text typed in a search: marked in the name. */
  query?: string
  /** The text typed in a search of messages: marked in the preview. */
  previewQuery?: string
  /** A picture of the room; initials when absent. */
  avatar?: ReactNode
  /**
   * The compact view of the list: a 32 px avatar and tighter rows, the
   * last message still shown (D261).
   */
  isDense?: boolean
  /** When the room last moved (« 10:34 », « Mon », « 28 Jul »). */
  time?: string
  /** Who wrote the last message, in a room of several people. */
  sender?: string
  /** The last message: one line under the sender, two without. */
  preview?: string
  /** The preview is the name of a file: drawn as it is, not as Markdown. */
  isPreviewPlain?: boolean
  /** The last message is a picture or a video: its icon before the text. */
  media?: 'image' | 'video'
  /** The last message is the user's: its ticks, when nothing is unread. */
  tick?: { isRead: boolean; label: string }
  /** The room is muted: a crossed-out speaker beside the name, named so. */
  mutedLabel?: string
  /** A favourite (pinned in the mockups): a pin beside the name, named so. */
  pinnedLabel?: string
  /** The room is end-to-end encrypted: a key beside the name, named so. */
  encryptedLabel?: string
  /** An assistant was brought in: its mark beside the name, named so. */
  assistantLabel?: string
  /** Right after the name: the emoji of the status of the other person. */
  nameMark?: ReactNode
  unreadCount: number
  /** Someone named the user: « @ » alone in the badge, without the count. */
  hasMention: boolean
  /**
   * A followed thread has unread replies: a thread icon before the badge, or
   * in its place with no count nor mention, named so (« Unread thread
   * replies »).
   */
  threadLabel?: string
  /**
   * « Mark as unread »: with nothing counted nor a mention, a dot in place
   * of the badge, no number (D615).
   */
  isMarkedUnread?: boolean
  isSelected: boolean
  onOpen: () => void
  /**
   * The row is being opened (a direct conversation still being made): it
   * says so (`aria-busy`), stays in place with its name, and a press does
   * nothing until it ends. Only this row waits; the others stay usable (D365).
   */
  isBusy?: boolean
  /**
   * Accessible label of the badge (« 3 unread messages »), or of the dot
   * (« Marked as unread »).
   */
  unreadLabel: string
  /** A menu button beside the row (not inside it: no button in a button). */
  menu?: ReactNode
  /** A button left of the menu, shown with it (« + » of a space). */
  action?: ReactNode
  /** What the conversation is: a small badge on the avatar tells it. */
  kind?: RoomKindBadge
  /**
   * How many spaces up the room sits under, 0 at the top: a room of a space
   * is indented under it, with a small avatar and no badge (Figma).
   */
  depth?: number
  /**
   * A space with rooms under it: the chevron that folds them, always shown
   * beside the menu. `label` says what a press does (« Hide the rooms of… »).
   */
  expander?: { isOpen: boolean; label: string; onToggle: () => void }
  /**
   * A line in grey italics in place of the last message: who is typing, or
   * the space of a favourite. It comes before `draft`.
   */
  detail?: string
  /**
   * What the user started to write and did not send, in place of the last
   * message: its label in red, then the text upright (Clément, 2026-11-28).
   */
  draft?: { label: string; text: string }
  /**
   * The line under the name of a space: « 4 rooms », then « · 5 unread » in
   * primary and « · @ » named `mention` when folded (twake-on-matrix#3855).
   * Comes before the last message.
   */
  summary?: { text: string; unread?: string; mention?: string }
  /**
   * The name in bold: a room of a space with something unread in it, or a
   * folded space whose summary shows something waiting.
   */
  isNameBold?: boolean
  /**
   * The row is an option of a listbox (Spotchat): the focus stays in the
   * field, which points at the selected row by this id.
   */
  optionId?: string
  /**
   * Who is in the call of a voice room: shown in place of the last message.
   * The row then is a toggle, `isPressed` telling whether the user is in.
   */
  participants?: ReactNode
  isPressed?: boolean
  /**
   * Selection mode (the list is being tidied): the row shows a checkbox and
   * a press ticks it in place of opening the room.
   */
  selection?: { isChecked: boolean }
  /**
   * Ticks the row: a press in selection mode, a ctrl or cmd press out of it.
   * `isRange` is the shift key. `selectId` marks the row for the range.
   */
  onSelect?: (isRange: boolean) => void
  selectId?: string
  'data-testid'?: string
}

/** The indent of one level of spaces, in theme units (24 px). */
export const LEVEL_INDENT = 3
/**
 * The corners of a row of the left column, a pill of 12 px: spread into the
 * `sx` of its button. Four longhand properties, each a string: a number
 * would be scaled by the theme. Used by: RoomRow, ListRowButton.
 */
export const ROW_PILL = {
  borderTopLeftRadius: '12px',
  borderTopRightRadius: '12px',
  borderBottomLeftRadius: '12px',
  borderBottomRightRadius: '12px'
}
/** The room a small button of the row takes, with a few pixels to spare. */
const MENU_BUTTON_WIDTH = 32
/**
 * Right padding of a folded space with its count, in spacing units (72 px):
 * the chevron at 8 px from the edge (30 px), then the count, « 99+ » at most.
 */
const BESIDE_CHEVRON_ROOM = 9
/** Added to it for the thread icon before a count, in spacing units. */
const THREAD_ICON_ROOM = 3
/** The avatar of a row at the top and of a room of a space, airy or compact. */
const AVATAR_SIZE = { top: 48, child: 32 }
const DENSE_AVATAR_SIZE = { top: 32, child: 24 }
/** The bottom-right corner of the avatar, a little past its edge. */
const CORNER = { position: 'absolute', right: -2, bottom: -2 } as const

/**
 * The line between two rows at the top of a list: from the start of the name
 * (inset 8 + button padding 16 + avatar + gap 8) to the right padding of the
 * button, in px. Shared with `ListRows`, whose rows have the same insets.
 */
export const ROW_LINE = { left: 32 + AVATAR_SIZE.top, right: 24 } as const

/** The size of the avatar of a row: 48 px as Figma, 32 px under a space. */
export const roomAvatarSize = (depth: number, isDense: boolean): number => {
  const sizes = isDense ? DENSE_AVATAR_SIZE : AVATAR_SIZE
  return depth > 0 ? sizes.child : sizes.top
}

// The text colour of each background, in both schemes: white on the light
// blue of the dark theme was 1.7:1. The colour says what waits: red for
// what targets the user (a mention, the bell), blue for a count or the dot
// of a room marked unread, grey for a muted room (D187), which wins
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

/**
 * The pill holding a count, and the dot of a room marked unread (D615). The
 * pill and its count follow the text size of the settings (D261, D632): a
 * fixed 10 px count stayed small in large text.
 */
const BADGE_SHAPES = {
  pill: {
    minWidth: rem(16),
    height: rem(16),
    px: 0.5,
    borderRadius: 8,
    fontSize: rem(10),
    fontWeight: 500,
    // 9 → 10 → 99+: the pill keeps its width, the row does not move
    ...tabularNums
  },
  dot: { width: 8, height: 8, borderRadius: '50%' }
} as const

/** The airy list (not compact) draws its badges a little larger (Clément, 2026-11-13). */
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

/**
 * The unread badge of a room, of a folded section of the list, of the bottom
 * bar and of the activity: one pill holding the count (99+ at most), or
 * « @ » alone when someone named the user, the count then left out
 * (Clément, 2026-11-06). The pill is red for what targets the user (its
 * « @ », the bell: `isAlert`), blue for a count, grey when muted, even with
 * a mention (D187). `isDot`: a blue dot of 8 px with no text, for a room
 * marked unread with nothing counted (D615). `isLarge`: the airy room list
 * draws it at 20 px (dot 10 px), the other places keep 16 px.
 *
 * Used by: RoomRow (the right end of the row, D608, or beside the chevron of
 * a folded space, D625), SectionTitle, BottomNav,
 * IconAction, ActivityScreen.
 */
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
  /** Red: it targets the user. A mention by default; the muted grey wins. */
  isAlert?: boolean
  /** A muted room: grey in place of blue or red (D187). */
  isMuted?: boolean
  /** A dot, no text: `count` and `hasMention` are not shown (D615). */
  isDot?: boolean
  /** The larger size of the airy room list. */
  isLarge?: boolean
  /** Accessible label (« 3 unread messages », « Marked as unread »). */
  label: string
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      component="span"
      // Named as a picture: a plain span may not carry a name (ARIA 1.2),
      // and « 3 » alone would be read without saying of what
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
        // The count inherited the line-height of the row: its line box was
        // taller than the digit and the digit sat off-centre (#1110)
        lineHeight: 1
      }}
    >
      {/* Being named says more than the count: « @ » alone */}
      {isDot ? null : hasMention ? '@' : count > 99 ? '99+' : count}
    </Box>
  )
}

/**
 * What a row or a folded section says is unread: the thread icon when
 * followed threads have unread replies, as large as the badge, then the
 * `UnreadBadge` of the count, « @ » or the dot. Nothing when none. Blue, grey
 * when muted (D187). A plain render of props.
 *
 * Used by: RoomRow, SectionTitle.
 */
export function UnreadMarks({
  threadLabel,
  'data-testid': testId,
  ...badge
}: Parameters<typeof UnreadBadge>[0] & {
  /** The thread icon shows, named so; absent: none. */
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
    // One element of the row with the icon: the row menu rules (hidden,
    // margin before an action on touch screens) apply to the pair once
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
        // A picture of its own, named: never part of the count
        role="img"
        aria-label={threadLabel}
        sx={{
          color: isMuted ? 'text.secondary' : 'primary.main',
          display: 'inline-flex',
          // Follows the text size setting, as the badge (D261)
          '& svg': { width: size, height: size }
        }}
      >
        <Icon icon={Thread} />
      </Box>
      {mark}
    </Box>
  )
}

/**
 * A draft in place of the last message: « Draft: half written », the label
 * in the red of errors, the text upright in grey, one line cut by an
 * ellipsis. A plain render of props; the colours are CSS variables of the
 * theme, so they follow the light or dark scheme.
 *
 * Used by: RoomRow (the line under the name).
 */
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

/**
 * The summary of a space under its name: « 4 rooms », and when folded
 * « · 5 unread » in primary and « · @ » in the error colour, each its own
 * element; the « @ » is named by `mention` (« 1 mention »), as the badge of
 * a row is. A plain render of props; the colours are CSS variables of the
 * theme.
 *
 * Used by: RoomRow (the line under the name of a space).
 */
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
      // A row of parts: only « N rooms » gives way and ellipsizes; the
      // unread count and the « @ » are never cut, at 320 px or under the
      // text spacing of WCAG 1.4.12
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
        // `pre` keeps the spaces around « · », trimmed at the edge of a
        // flex item otherwise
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
            // Named as a picture, as the « @ » badge of a row: « @ » alone
            // would not say a mention waits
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

/**
 * The kind of a room (space, channel, public, broadcast, voice) as a small
 * round badge on the bottom-right corner of its avatar, read or unread.
 * A plain render of props: its fill follows the hover, focus and selection
 * of the row by CSS selectors on the parent `ListItemButton`, no state.
 *
 * Used by: RoomRow (the corner of the avatar).
 */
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
  // 20 px on the avatar of 48 px, as the Figma list (Clément, 2026-10-20);
  // 14 px on the smaller ones (D191); compact: 16 px and a 12 px glyph
  const size = isLarge ? 20 : isDense ? 16 : 14
  const iconSize = isLarge ? 14 : isDense ? 12 : 9
  return (
    // No ring, the fill of the row around it, as in Figma (D601,
    // 2026-11-06): the page colour, then the translucent tint of the row
    // laid over it, so it stays opaque over the corner of the avatar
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
        // The states of the row, in the order its own rules win: hover
        // only where there is a pointer (MUI resets it on touch), focus
        // and selection in the grey of twake-mui, selected and hovered
        // darker (the sx of the row below)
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

/**
 * A conversation in the room list: avatar with its kind, name and marks,
 * time, last message, and the unread count at the right end of the row (a
 * dot there for a room only marked unread, D615). A folded space shows that
 * count beside its chevron instead, one group « [25] ⌄ » (D625).
 */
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
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  // A folded space: its count goes beside its chevron, outside the row
  // button, as the chevron is a button of its own (D625)
  const isBesideChevron = Boolean(expander && !expander.isOpen && !selection)
  const hasThread = threadLabel !== undefined
  const isCounted = unreadCount > 0 || hasMention
  // The dot shows only when nothing else does (D615); the time hides for any
  const isDot = isMarkedUnread && !isCounted && !hasThread
  const isUnread = isCounted || hasThread || isDot
  const besideRoom =
    BESIDE_CHEVRON_ROOM + (hasThread && isCounted ? THREAD_ICON_ROOM : 0)
  // The line under the name, and the time: 13 px, 11 px in compact so the
  // name stands out (D589, D599); rem() keeps the text size setting (D261)
  const detailSize = isDense ? rem(11) : rem(13)
  const badge = isUnread ? (
    <UnreadMarks
      threadLabel={threadLabel}
      count={unreadCount}
      hasMention={hasMention}
      // Red with a mention, blue otherwise; grey when muted (D187)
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
  // Whether lines show under the name; the height does not depend on it
  const hasDetails =
    Boolean(detail ?? draft ?? summary ?? sender ?? preview) ||
    Boolean(participants)
  // Typing or a draft takes the place of the last message
  // (truthiness, as the lines below test it: an empty detail is none)
  const hasNote = Boolean(detail) || Boolean(draft)

  const row = (
    <ListItemButton
      selected={isSelected}
      onClick={event => {
        // Not `disabled`: the row keeps its focus and its name read out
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
        // As the Figma list (56 px high), its 8 px around now inside the row
        // so that the selected and hover colours reach the edges of the
        // list; a room of a space indented under it
        pl: 2 + depth * LEVEL_INDENT,
        // Room kept for the chevron of a space: the time ends before it;
        // for the count beside it too, « 99+ » included
        pr:
          isBesideChevron && isUnread
            ? besideRoom
            : expander && !selection
              ? 6
              : 2,
        // Compact keeps a little air between two rooms (Clément, 2026-10-28)
        py: 0.5,
        minHeight: isDense ? 36 : depth > 0 ? 36 : 48,
        ...ROW_PILL,
        alignItems: 'center',
        // A long press opens the menu: no callout or selection of iOS
        WebkitTouchCallout: 'none',
        [CANNOT_HOVER]: { userSelect: 'none' },
        // The colours of NavItem of twake-mui: a grey pill, the name in
        // blue (D230)
        '&.Mui-selected': { backgroundColor: palette.action.selected },
        // Being opened: dimmed in place, nothing moves (no spinner for text)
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
          // fontSize: the status mark takes the size of the name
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
            // A name in Arabic reads right to left, its start kept by the
            // ellipsis
            dir="auto"
            // A capital first, whatever its owner typed (D209); an id as it
            // is (D383)
            className={capitalisedName(name)}
            sx={{
              minWidth: 0,
              // Medium, read or not, as the Figma list: the badge tells;
              // bold for a room of a space with something unread, or a folded
              // space whose summary shows it (twake-on-matrix#3855)
              fontSize: rem(14),
              fontWeight: isNameBold ? 700 : 500,
              letterSpacing: '0.25px',
              color: 'text.primary',
              // Nothing under it: centred on the row with its marks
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
          {/* Hidden while the unread badge shows, at the end of the row or
              beside the chevron */}
          {time && !isUnread ? (
            <Typography
              variant="caption"
              color="text.secondary"
              data-testid="room-time"
              data-gives-way
              // On the right, past a short name and its icon
              sx={{
                flexShrink: 0,
                ml: 'auto',
                fontWeight: 500,
                color: palette.text.secondary,
                // The size of the line under the name (Clément, 2026-11-25)
                fontSize: detailSize,
                // The times line up at the right edge of the list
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
                // One line under the name: who wrote, then the start of the
                // first line of their message
                <Typography
                  variant="caption"
                  component="div"
                  color="text.secondary"
                  noWrap
                  // The author starts with a capital, as the name (D209), an
                  // id as it is (D383); the line, not its inline span, takes
                  // ::first-letter
                  className={sender ? capitalisedName(sender) : undefined}
                  sx={{
                    fontWeight: 500,
                    color: palette.text.secondary,
                    fontSize: detailSize
                  }}
                >
                  {sender ? (
                    <span>
                      {/* Set apart: an author in Arabic keeps the « : » after it */}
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
      {/* A flex item of the row: centred on its whole height, past the text */}
      {isBesideChevron ? null : badge}
      {selection ? (
        <Box
          component="span"
          aria-hidden
          data-testid="room-row-check"
          sx={{ flexShrink: 0, display: 'inline-flex' }}
        >
          {/* The row is the control: the box only shows its state */}
          <Checkbox
            checked={selection.isChecked}
            disableRipple
            // Not a control of its own: out of the tab order and of the tree
            slotProps={{ input: { disabled: true } }}
            sx={{ p: 0, pointerEvents: 'none' }}
          />
        </Box>
      ) : null}
    </ListItemButton>
  )
  const menuRoom = `${String(MENU_BUTTON_WIDTH * ((menu ? 1 : 0) + (action ? 1 : 0)))}px`
  // A row of a list is an item of it (RGAA 9.3), with or without its menu
  return (
    <Box
      component="li"
      role={optionId ? 'presentation' : undefined}
      sx={{
        listStyle: 'none',
        position: 'relative',
        // The row sits 8 px in from each edge of the list (selected and hover
        // grey do not touch them); the absolute boxes below add it to their
        // offsets, the line is placed from the edge of this item
        px: '8px',
        // Off-screen rows are neither laid out nor painted (a list of 500
        // rooms); native, so find-in-page and keyboard focus still reach them
        ...skipOffScreen(depth > 0 || isDense ? 44 : 56),
        // A line across the list between two conversations at the top, also
        // after an open space (its rooms are the item before); none between
        // a space and its rooms, nor in the reduced view (Figma)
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
        // The menu takes the place of the time, the ticks and the unread
        // count, which give way; nothing else moves (the kind on the avatar
        // is no gives-way)
        '&:has([data-row-menu] :focus-visible) [data-gives-way], &:has([data-row-menu] [data-open="true"]) [data-gives-way]':
          { visibility: 'hidden' },
        // The unread count, past the text, leaves the flow: hidden only, its
        // column would add to the room the text makes for the menu (D608)
        '&:has([data-row-menu] :focus-visible) [data-row-text] ~ [data-gives-way], &:has([data-row-menu] [data-open="true"]) [data-row-text] ~ [data-gives-way]':
          { display: 'none' },
        // The name and the last message end before the menu, never under it
        '&:has([data-row-menu] :focus-visible) [data-row-text], &:has([data-row-menu] [data-open="true"]) [data-row-text]':
          { pr: menuRoom },
        // Hover only where there is one: on a touch screen the first tap
        // would only show it (iOS), and the row must open at once. A long
        // press opens the menu there
        // The action stays shown (no hover to reveal it) and the row text
        // makes room for it; the « … » is no target for a tap meant for the
        // row, a long press opens its menu
        [CANNOT_HOVER]: {
          '& [data-row-menu]': { opacity: 1 },
          // Out of the flow: hidden only, it kept its width and pushed the
          // action over the time
          '& [data-row-more]:not(:has([data-open="true"]))': {
            display: 'none'
          },
          '&:has([data-row-action]) [data-row-text]': {
            pr: `${String(MENU_BUTTON_WIDTH)}px`
          },
          // The unread count, past the text, ends before the action too
          '&:has([data-row-action]) [data-row-text] ~ [data-gives-way]': {
            mr: `${String(MENU_BUTTON_WIDTH)}px`
          },
          // The action of a folded space stays shown: left of the count
          // beside the chevron, never over it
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
          // The thread icon widens the room beside the chevron: given back to
          // the name while the marks are hidden. Not on a touch screen, where
          // the action stays left of that room
          ...(isBesideChevron &&
            besideRoom > BESIDE_CHEVRON_ROOM && {
              '&:hover:has([data-row-menu]) .MuiListItemButton-root, &:has([data-row-menu] :focus-visible) .MuiListItemButton-root, &:has([data-row-menu] [data-open="true"]) .MuiListItemButton-root':
                { pr: BESIDE_CHEVRON_ROOM }
            })
        }
      }}
    >
      {row}
      {/* Selection mode: the square at the end of the row takes their place */}
      {(menu || action) && !selection ? (
        <Box
          data-row-menu
          sx={{
            display: 'flex',
            position: 'absolute',
            // Left of the chevron when there is one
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

/**
 * The chevron that folds and unfolds a space, at the right end of its row,
 * and the count of a folded one right before it: one group « [25] ⌄ »
 * (D625). Outside the row button, as it is a button of its own; the count
 * gives way to the row menu as at the end of a row (it takes its place).
 *
 * Used by: RoomRow.
 */
function SpaceChevron({
  expander,
  badge
}: {
  expander: NonNullable<RoomRowProps['expander']>
  /** The unread badge of a folded space, before the chevron. */
  badge: ReactNode
}): ReactElement {
  return (
    // Placed by a box: IconAction wraps its button in a span that would
    // otherwise stay in the flow, under the row
    <Box
      data-beside-chevron
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.25,
        position: 'absolute',
        right: 16,
        // Centred on the row, in the room kept by its padding: never
        // over the time, whatever the density or the text size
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
          // The chevron of NavDropdown of twake-mui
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
            // expand_less while open, expand_more folded (#3855)
            transform: expander.isOpen ? 'rotate(180deg)' : undefined
          }}
        />
      </IconAction>
    </Box>
  )
}
