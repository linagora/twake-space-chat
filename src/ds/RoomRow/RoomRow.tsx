// Local design system: a conversation in a list, as the Flutter Twake Chat
// draws it: avatar, name and time, then who wrote last and what, with the
// unread count (or the ticks of the last message of the user) under the
// time. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import {
  Check,
  Cube,
  Globe,
  Icon,
  Image,
  Peoples,
  Pin,
  Videos
} from '@linagora/twake-icons'
import { Box, ListItemButton, Typography, useTheme } from '@linagora/twake-mui'

import { AssistantMark } from '@/ds/AssistantMark/AssistantMark'
import { Highlight } from '@/ds/Highlight/Highlight'
import { IconAction } from '@/ds/IconAction/IconAction'
import { InlineMarkdown } from '@/ds/InlineMarkdown/InlineMarkdown'
import { firstPreviewLine } from '@/ds/InlineMarkdown/parseInlineMarkdown'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { ReadTicks } from '@/ds/ReadTicks/ReadTicks'
import { Campaign, ExpandMore, Mic, VolumeOff } from '@/ds/icons'

/** A direct conversation has none: its avatar is the person (Figma). */
export type RoomKindBadge =
  'space' | 'channel' | 'public' | 'broadcast' | 'voice'

const KIND_ICONS = {
  space: <Icon icon={Cube} size={9} />,
  channel: <Icon icon={Peoples} size={9} />,
  public: <Icon icon={Globe} size={9} />,
  broadcast: <Icon icon={Campaign} size={9} />,
  voice: <Icon icon={Mic} size={9} />
} satisfies Record<RoomKindBadge, ReactElement>

export interface RoomRowProps {
  name: string
  /** The text typed in a search: marked in the name. */
  query?: string
  /** The text typed in a search of messages: marked in the preview. */
  previewQuery?: string
  /** A picture of the room; initials when absent. */
  avatar?: ReactNode
  /**
   * The reduced view of the list: a small avatar, the name and the unread
   * count on one line, neither the time nor the last message.
   */
  isDense?: boolean
  /** When the room last moved (« 10:34 », « Mon », « 28 Jul »). */
  time?: string
  /** Who wrote the last message, in a room of several people. */
  sender?: string
  /** The last message: one line under the sender, two without. */
  preview?: string
  /** The last message is a picture or a video: its icon before the text. */
  media?: 'image' | 'video'
  /** The last message is the user's: its ticks, when nothing is unread. */
  tick?: { isRead: boolean; label: string }
  /** The room is muted: a crossed-out speaker beside the name, named so. */
  mutedLabel?: string
  /** A favourite (pinned in the mockups): a pin beside the name, named so. */
  pinnedLabel?: string
  /** An assistant was brought in: its mark beside the name, named so. */
  assistantLabel?: string
  unreadCount: number
  /** Someone named the user: « @ » beside the badge. */
  hasMention: boolean
  isSelected: boolean
  onOpen: () => void
  /** Accessible label of the badge (« 3 unread messages »). */
  unreadLabel: string
  /** A menu button beside the row (not inside it: no button in a button). */
  menu?: ReactNode
  /** A button left of the menu, shown with it (« + » of a space). */
  action?: ReactNode
  /** What the conversation is: a small badge on the avatar tells it. */
  kind?: RoomKindBadge
  /**
   * The conversation with the assistant: a shimmering border around the row
   * (still when the reader asks for less motion).
   */
  isShimmering?: boolean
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
   * What the user started to write and did not send: shown in italics in
   * place of the last message.
   */
  detail?: string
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
const LEVEL_INDENT = 3
/** The room a small button of the row takes, with a few pixels to spare. */
const MENU_BUTTON_WIDTH = 32
/** The avatar of a row at the top, of a room of a space, of the reduced view. */
const AVATAR_SIZE = { top: 32, child: 20, dense: 24 }

/**
 * The size of the avatar of a row: 32 px, 20 px under a space (smaller than
 * the 48 px of Figma, asked by Clément).
 */
export const roomAvatarSize = (depth: number, isDense: boolean): number =>
  isDense ? AVATAR_SIZE.dense : depth > 0 ? AVATAR_SIZE.child : AVATAR_SIZE.top

/**
 * The unread count of a room, or of a folded section of the list: « @ »
 * beside it when someone named the user.
 */
export function UnreadBadge({
  count,
  hasMention,
  isMuted = false,
  isAlert = false,
  label,
  'data-testid': testId
}: {
  count: number
  hasMention: boolean
  /** A muted room: a grey count in place of the blue one (D187). */
  isMuted?: boolean
  /** The red count of the bottom bar (Library Twake « bottom nav »). */
  isAlert?: boolean
  /** Accessible label (« 3 unread messages »). */
  label: string
  'data-testid'?: string
}): ReactElement {
  const pill = {
    flexShrink: 0,
    minWidth: 16,
    height: 16,
    px: 0.5,
    borderRadius: 8,
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 10,
    fontWeight: 500
  } as const
  return (
    <Box
      component="span"
      // Named as a picture: a plain span may not carry a name (ARIA 1.2),
      // and « 3 » alone would be read without saying of what
      role="img"
      aria-label={label}
      data-testid={testId}
      data-gives-way
      sx={{ display: 'inline-flex', flexShrink: 0, gap: 0.5 }}
    >
      {/* « @ » before the count, in the same blue (Figma): someone named
          the user */}
      {hasMention ? (
        <Box
          component="span"
          sx={{
            ...pill,
            color: 'primary.contrastText',
            backgroundColor: 'primary.main'
          }}
        >
          @
        </Box>
      ) : null}
      {count > 0 || !hasMention ? (
        <Box
          component="span"
          // The text colour of each background, in both schemes: white on
          // the light blue of the dark theme was 1.7:1. Grey when muted
          sx={{
            ...pill,
            color: isMuted
              ? 'text.primary'
              : isAlert
                ? 'error.contrastText'
                : 'primary.contrastText',
            backgroundColor: isMuted
              ? 'action.disabledBackground'
              : isAlert
                ? 'error.main'
                : 'primary.main'
          }}
        >
          {count > 99 ? '99+' : count}
        </Box>
      ) : null}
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
  media,
  tick,
  mutedLabel,
  pinnedLabel,
  assistantLabel,
  unreadCount,
  hasMention,
  isSelected,
  onOpen,
  unreadLabel,
  menu,
  action,
  kind,
  isShimmering = false,
  depth = 0,
  expander,
  detail,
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
  const isUnread = unreadCount > 0 || hasMention
  const firstLine = preview ? firstPreviewLine(preview) : ''
  // Whether lines show under the name; the height does not depend on it
  const hasDetails =
    !isDense && (Boolean(detail ?? sender ?? preview) || Boolean(participants))

  const badge = isUnread ? (
    <UnreadBadge
      count={unreadCount}
      hasMention={hasMention}
      isMuted={Boolean(mutedLabel)}
      label={unreadLabel}
      data-testid="unread-badge"
    />
  ) : null

  const row = (
    <ListItemButton
      selected={isSelected}
      onClick={event => {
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
      sx={{
        gap: 1,
        // As the Figma list (8 px around, 56 px high): a room of a space
        // indented under it
        mx: 1,
        pl: 1 + depth * LEVEL_INDENT,
        pr: 1,
        py: isDense ? 0.25 : 0.5,
        minHeight: isDense ? 36 : depth > 0 ? 36 : 48,
        alignItems: 'center',
        // Light blue, as the Twake Chat mockup selects a conversation; in
        // the reduced view a grey pill, the name in blue
        '&.Mui-selected, &.Mui-selected:hover': {
          backgroundColor: isDense
            ? palette.action.selected
            : theme.alpha(palette.primary.main, 0.12)
        },
        // A light 2 px border with a white glint passing along it, on its own
        // layer: the fill and the selection of the row stay as they are
        ...(isShimmering && {
          '&::before': {
            content: '""',
            position: 'absolute',
            inset: 0,
            padding: '2px',
            borderRadius: 'inherit',
            pointerEvents: 'none',
            background: `linear-gradient(110deg, transparent 40%, rgba(255, 255, 255, 0.95) 50%, transparent 60%), ${palette.divider}`,
            backgroundSize: '250% 100%, 100% 100%',
            backgroundRepeat: 'no-repeat',
            animation: 'room-row-shimmer 3s ease-in-out infinite',
            mask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)',
            maskComposite: 'exclude'
          },
          '@keyframes room-row-shimmer': {
            from: { backgroundPosition: '150% 0, 0 0' },
            to: { backgroundPosition: '-50% 0, 0 0' }
          }
        })
      }}
    >
      <Box sx={{ position: 'relative', flexShrink: 0, display: 'flex' }}>
        {avatar ?? (
          <NameAvatar size={roomAvatarSize(depth, isDense)} name={name} />
        )}
        {kind && depth === 0 && !isDense ? (
          // The kind, at a glance, in the bottom-right corner
          <Box
            aria-hidden
            data-testid="room-kind-badge"
            data-kind={kind}
            sx={{
              position: 'absolute',
              right: -2,
              bottom: -2,
              width: 14,
              height: 14,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'text.secondary',
              backgroundColor: 'background.paper',
              boxShadow: `0 0 0 1px ${palette.divider}`
            }}
          >
            {KIND_ICONS[kind]}
          </Box>
        ) : null}
      </Box>
      <Box
        data-row-text
        sx={{ flex: 1, minWidth: 0, ...(expander && !hasDetails && { pr: 4 }) }}
      >
        <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
          <Typography
            variant="body2"
            component="div"
            noWrap
            data-testid="room-name"
            sx={{
              minWidth: 0,
              // Medium, read or not, as the Figma list: the badge tells
              fontSize: 14,
              fontWeight: 500,
              letterSpacing: '0.25px',
              // A capital first, whatever its owner typed (D209)
              '&::first-letter': { textTransform: 'uppercase' },
              // Its marks right of it, the badge pushed right on its own
              ...(isDense && {
                alignSelf: 'center',
                color: isSelected ? 'primary.dark' : undefined
              })
            }}
          >
            <Highlight text={name} query={query} />
          </Typography>
          {assistantLabel ? (
            <AssistantMark
              label={assistantLabel}
              data-testid="room-assistant"
            />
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
                color: 'text.secondary'
              }}
            >
              <Icon icon={Pin} size={16} />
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
                color: 'text.secondary'
              }}
            >
              <VolumeOff
                width={16}
                height={16}
                fill="currentColor"
                aria-hidden
              />
            </Box>
          ) : null}
          {time && !isDense ? (
            <Typography
              variant="caption"
              color="text.secondary"
              data-testid="room-time"
              data-gives-way
              // On the right, past a short name and its icon
              sx={{ flexShrink: 0, ml: 'auto', fontWeight: 500 }}
            >
              {time}
            </Typography>
          ) : null}
          {/* Nothing under the name (« Activity »): the badge beside it,
              not alone on an empty second line */}
          {badge && !hasDetails ? (
            <Box
              component="span"
              sx={{
                display: 'flex',
                alignSelf: 'center',
                ml: time && !isDense ? 0 : 'auto'
              }}
            >
              {badge}
            </Box>
          ) : null}
        </Box>
        {hasDetails ? (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 1,
              // The chevron of a space sits under the time, at the end
              ...(expander && { pr: 4 })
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
                  sx={{ fontStyle: 'italic' }}
                >
                  {detail}
                </Typography>
              ) : null}
              {participants && !detail ? participants : null}
              {(sender ?? preview) && !detail && !participants ? (
                // One line under the name: who wrote, then the start of the
                // first line of their message
                <Typography
                  variant="caption"
                  component="div"
                  color="text.secondary"
                  noWrap
                  sx={{ fontWeight: 500 }}
                >
                  {sender ? (
                    <Box component="span">
                      {preview ? `${sender} : ` : sender}
                    </Box>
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
            {badge}
          </Box>
        ) : null}
      </Box>
      {selection ? (
        <Box
          component="span"
          aria-hidden
          data-testid="room-row-check"
          sx={{
            flexShrink: 0,
            width: 20,
            height: 20,
            // A square at the end of the row (Figma « Unselect »)
            borderRadius: '4px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: 2,
            borderColor: selection.isChecked
              ? 'primary.main'
              : 'text.secondary',
            color: 'primary.contrastText',
            backgroundColor: selection.isChecked ? 'primary.main' : undefined
          }}
        >
          {selection.isChecked ? <Icon icon={Check} size={14} /> : null}
        </Box>
      ) : null}
    </ListItemButton>
  )
  // A row of a list is an item of it (RGAA 9.3), with or without its menu
  return (
    <Box
      component="li"
      role={optionId ? 'presentation' : undefined}
      sx={{
        listStyle: 'none',
        position: 'relative',
        // A line across the list between two conversations at the top, also
        // after an open space (its rooms are the item before); none between
        // a space and its rooms, nor in the reduced view (Figma)
        ...(depth === 0 &&
          !isDense && {
            'li + &::before': {
              content: '""',
              position: 'absolute',
              top: 0,
              left: 8,
              right: 8,
              borderTop: 1,
              borderColor: 'divider'
            }
          }),
        '& [data-row-menu]': { opacity: 0 },
        '&:hover [data-row-menu], & [data-row-menu]:has(:focus-visible), & [data-row-menu]:has([data-open="true"])':
          { opacity: 1 },
        // The menu takes the place of the time, the count and the ticks,
        // which give way; nothing else moves
        '&:hover:has([data-row-menu]) [data-gives-way], &:has([data-row-menu] :focus-visible) [data-gives-way], &:has([data-row-menu] [data-open="true"]) [data-gives-way]':
          { visibility: 'hidden' },
        // The name and the last message end before the menu, never under it
        '&:hover:has([data-row-menu]) [data-row-text], &:has([data-row-menu] :focus-visible) [data-row-text], &:has([data-row-menu] [data-open="true"]) [data-row-text]':
          {
            pr: `${String(MENU_BUTTON_WIDTH * ((menu ? 1 : 0) + (action ? 1 : 0)))}px`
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
            right: expander ? 44 : 12,
            top: '50%',
            transform: 'translateY(-50%)'
          }}
        >
          {action}
          {menu}
        </Box>
      ) : null}
      {expander && !selection ? (
        // Placed by a box: IconAction wraps its button in a span that would
        // otherwise stay in the flow, under the row
        <Box
          sx={{
            display: 'flex',
            position: 'absolute',
            right: 8,
            // On the line of the last message, under the time (Figma);
            // beside the name when there is none
            ...(hasDetails
              ? { bottom: 0 }
              : { top: '50%', transform: 'translateY(-50%)' })
          }}
        >
          <IconAction
            size="small"
            label={expander.label}
            aria-expanded={expander.isOpen}
            data-testid="room-row-expander"
            onClick={expander.onToggle}
            sx={{
              color: 'text.secondary',
              '& svg': { transition: 'transform 150ms' },
              '@media (prefers-reduced-motion: reduce)': {
                '& svg': { transition: 'none' }
              }
            }}
          >
            <ExpandMore
              width={20}
              height={20}
              fill="currentColor"
              aria-hidden
              style={{
                transform: expander.isOpen ? undefined : 'rotate(-90deg)'
              }}
            />
          </IconAction>
        </Box>
      ) : null}
    </Box>
  )
}
