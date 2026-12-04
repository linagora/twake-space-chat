// Local design system: a chat bubble, as in the Twake Chat mockups: white on
// the grey timeline for others, with their name on the first message of a
// group and their avatar and the tail on the last, light blue for the user. Candidate for twake-ui.
import {
  Children,
  useRef,
  type ReactElement,
  type ReactNode,
  type RefObject
} from 'react'

import { Check, Icon, Pin } from '@linagora/twake-icons'
import {
  Box,
  ButtonBase,
  Tooltip,
  keyframes,
  Typography,
  useTheme
} from '@linagora/twake-mui'

import { TILE_MORE } from '@/ds/AlbumGrid/AlbumGrid'
import { useShort } from '@/ds/Density/Density'
import { HoverReactionsHost } from '@/ds/MessageToolbar/MessageToolbar'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { capitalisedName } from '@/ds/capitalisedName'
import { useMenuAtPointer } from '@/ds/menuAtPointer'
import { messageText } from '@/ds/text'

import { CAN_HOVER, CANNOT_HOVER } from '../hover'
import { EASE_OUT } from '../motion'
import { skipOffScreen } from '../skipOffScreen'
import { FlatRow } from './FlatRow'
import { ForwardedMark, ShieldMark } from './ForwardedMark'
import {
  BUBBLE_RADIUS,
  QuoteGap,
  ReplyQuote,
  bubbleUnderQuote,
  type Quote
} from './ReplyQuote'

/** A stronger tint that settles on the highlight: the eye finds the message after a jump. */
const settling = keyframes({ from: { opacity: 1 }, to: { opacity: 0 } })

/**
 * The tint of a message row. The variable hands it to the gap of a reply
 * (`QuoteGap`), which covers the row with the wallpaper.
 */
const tinted = (color: string): object => ({
  backgroundColor: color,
  '--message-tint': color
})

/** A button of the toolbar whose menu is open. */
const EXPANDED = '[data-message-toolbar] [aria-expanded="true"]'
/**
 * The « … » of the last image of an album, else of the message. An album bubble
 * has a toolbar too (D699), on that same image: its menu opens from the
 * image's « … », as before (D414).
 */
const findMore = (bubble: HTMLElement): HTMLElement | undefined =>
  Array.from(bubble.querySelectorAll<HTMLElement>(TILE_MORE)).at(-1) ??
  bubble.querySelector<HTMLElement>(
    '[data-message-toolbar] [aria-haspopup="menu"]'
  ) ??
  undefined

/** The message under the pointer: its bubble, avatar and reactions, and the toolbar inside it. */
const HOVER = '[data-message-hover]:hover'

export interface MessageBubbleProps {
  isOwn: boolean
  /**
   * Every message on the left, the own ones too, as a flat row with no
   * bubble (the default: bubbles, own on the right).
   */
  isAllLeft?: boolean
  /** The content is one emoji alone: drawn big, with no bubble (D226). */
  jumboEmoji?: boolean
  author: string
  /** What a screen reader says of the message; absent: the author and the time. */
  label?: string
  /** A picture of the author; initials when absent. */
  avatar?: ReactNode
  /** Plain text, or the rendered content (formatted text). */
  content: ReactNode
  time: string
  /** Read tick or any status, after the time. */
  status?: ReactNode
  /** The id of the element, for a link to this message (`?event=`). */
  anchorId?: string
  /** The message a link points to: shown so that the eye finds it. */
  isHighlighted?: boolean
  /**
   * Makes the avatar and the name buttons that open the profile of the
   * author; `authorLabel` names them (« View the profile of Pierre »).
   */
  onAuthorClick?: () => void
  authorLabel?: string
  /** « Bot », beside the name of an author that is one. */
  botLabel?: string | null
  /** First message of a run by the same author: shows the name. */
  isFirstOfGroup?: boolean
  /** Last message of a run by the same author: shows the avatar, at its foot. */
  isLastOfGroup?: boolean
  /** One-to-one room: nobody to tell apart, no name; the avatar stays (D519). */
  isHideAuthor?: boolean
  /** The message this one answers, shown above the bubble (`ReplyQuote`). */
  quote?: Quote | null
  /** « Forwarded message »: a line at the top of the bubble. */
  forwardedLabel?: string | null
  /**
   * What the encryption did not vouch for (« Not encrypted », « Sent from an
   * unverified device », issue #1448): a line at the top, above « Forwarded ».
   */
  shieldLabel?: string | null
  /** « edited », before the time. */
  editedLabel?: string | null
  /**
   * What marks the message, in the row of the time, just before the time and
   * after « edited » (« Original » of a translated message).
   */
  beforeTime?: ReactNode
  /**
   * Actions shown while the pointer is on the message or focus is in it.
   * Null keeps their place: the bubble does not move once they come.
   */
  toolbar?: ReactNode
  /**
   * Short screen: the seen avatars, in the place of the toolbar, which
   * replaces them while the message is hovered or focused.
   */
  seen?: ReactNode
  /**
   * Reactions: a pill on the left of the row of the time, straddling the
   * foot of the bubble (12 px over it, 12 px under it); the time stays on the
   * right, the bubble widens to hold both (Clément, 2026-11-25).
   */
  reactions?: ReactNode
  /** The message is pinned: a pin before the time; `pinnedLabel` names it. */
  isPinned?: boolean
  pinnedLabel?: string
  /** Under the bubble and its reactions: what is not a reaction (a viewer). */
  footer?: ReactNode
  /** Attachment, link preview... under the text. */
  children?: ReactNode
  /**
   * The row of the thread of a root message: at the very foot of the
   * bubble, under the time, edge to edge (Figma 40528:51342).
   */
  thread?: ReactNode
  /**
   * The time beside the content, on its line, for a content of a few words (a
   * deleted message); it goes under it where both do not fit. `children` stay
   * under that line. It takes no `reactions`: that line does not draw them.
   */
  isOneLine?: boolean
  /** Compact layout: less space around and inside the bubble. */
  isDense?: boolean
  /**
   * Selection mode: the message is a checkbox, a press or Space ticks it
   * (`isRange`: with Shift), its own buttons and links are off.
   */
  selection?: { isChecked: boolean; onToggle: (isRange: boolean) => void }
  'data-testid'?: string
}

export const AVATAR_SIZE = 32
/** The place of the « … » beside the bubble. */
const TOOLBAR_SIZE = 32
/** Between the avatar and its bubble. */
export const AVATAR_GAP = 4

/** The avatar or the name as a button, when the author can be opened. */
function AuthorButton({
  onClick,
  label,
  isRound = false,
  isPointerOnly = false,
  children
}: {
  onClick: (() => void) | undefined
  label: string | undefined
  isRound?: boolean
  /**
   * The avatar repeats the button of the name: one stop for the keyboard
   * and one name for screen readers (its initials are not its label).
   */
  isPointerOnly?: boolean
  children: ReactNode
}): ReactElement {
  if (!onClick) return <>{children}</>
  return (
    <Tooltip title={label} describeChild>
      <ButtonBase
        aria-label={isPointerOnly ? undefined : label}
        aria-hidden={isPointerOnly || undefined}
        tabIndex={isPointerOnly ? -1 : undefined}
        data-testid="message-author"
        onClick={onClick}
        sx={theme => ({
          borderRadius: isRound ? '50%' : 1,
          // The name gives way inside the bubble, cut by its ellipsis (its
          // tooltip says it whole); the avatar keeps its size
          flexShrink: isRound ? 0 : 1,
          // A target of 24 px at least (WCAG 2.2, 2.5.8): a short name is
          // smaller
          minWidth: 24,
          minHeight: 24,
          textAlign: 'left',
          // Nothing underlines on hover (Clément, 2026-11-25): the name,
          // `primary.main` at rest, takes a stronger blue; the round avatar
          // keeps its look, the whole circle is the target
          ...(!isRound && {
            [CAN_HOVER]: {
              '&:hover > *': {
                color: theme.vars.palette.primary.dark,
                ...theme.applyStyles('dark', {
                  color: theme.vars.palette.primary.light
                })
              }
            }
          }),
          '&.Mui-focusVisible': { outline: 2, outlineColor: 'primary.main' }
        })}
      >
        {children}
      </ButtonBase>
    </Tooltip>
  )
}

/** The small « Bot » tag beside a name, as Telegram shows it. */
export function BotBadge({ label }: { label: string }): ReactElement {
  return (
    <Box
      component="span"
      data-testid="bot-badge"
      sx={{
        display: 'inline-block',
        // Beside a long name, in view: the name gives way
        flexShrink: 0,
        ml: 0.75,
        px: 0.75,
        borderRadius: 1,
        typography: 'caption',
        fontWeight: 600,
        lineHeight: '18px',
        color: 'text.secondary',
        border: 1,
        borderColor: 'divider',
        verticalAlign: 'middle'
      }}
    >
      {label}
    </Box>
  )
}

/** The bubble of a message. It tells its box to the quick reactions of the
 * hover (`HoverReactionsHost`), which are drawn inside it (a portal). */
export function MessageBubble(props: MessageBubbleProps): ReactElement {
  const bubbleRef = useRef<HTMLElement | null>(null)
  return (
    <HoverReactionsHost value={bubbleRef}>
      <MessageBubbleView {...props} bubbleRef={bubbleRef} />
    </HoverReactionsHost>
  )
}

function MessageBubbleView({
  isOwn,
  isAllLeft = false,
  jumboEmoji,
  author,
  label,
  avatar,
  content,
  time,
  status,
  isFirstOfGroup = true,
  isLastOfGroup = true,
  isHideAuthor = false,
  anchorId,
  isHighlighted = false,
  onAuthorClick,
  authorLabel,
  botLabel,
  quote,
  forwardedLabel,
  shieldLabel,
  editedLabel,
  beforeTime,
  toolbar,
  seen,
  reactions,
  isPinned = false,
  pinnedLabel,
  footer,
  children,
  thread,
  isOneLine = false,
  isDense = false,
  selection,
  bubbleRef,
  'data-testid': testId
}: MessageBubbleProps & {
  bubbleRef: RefObject<HTMLElement | null>
}): ReactElement {
  const theme = useTheme()
  const menuAtPointer = useMenuAtPointer(findMore)
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  // On the right: the avatar and the name are not drawn
  const onRight = isOwn && !isAllLeft
  // « All on the left »: a flat row, no bubble (`FlatRow`)
  const isFlat = isAllLeft
  const showsAuthor = !onRight && isFirstOfGroup && !isHideAuthor
  const avatarNode = avatar ?? <NameAvatar size={AVATAR_SIZE} name={author} />
  const showsAvatar = !onRight && isLastOfGroup
  // Opaque: the light blue of own messages, whatever lies behind
  const bubbleColor = isOwn
    ? `color-mix(in srgb, ${palette.primary.main} 12%, ${palette.background.paper})`
    : palette.background.paper
  // Under an image, a GIF or a poll, the time closes the bubble
  const hasChildren = Children.toArray(children).length > 0
  // The time beside the text: reactions and children keep their own row
  // (a normal screen: as before, whatever the reactions and children)
  const isShort = useShort()
  const isBeside = isOneLine && (!isShort || (!reactions && !hasChildren))
  const hasBottomRow = hasChildren && !isBeside
  const underQuote = bubbleUnderQuote(theme, !!quote, !!jumboEmoji)
  // The avatars give way to the toolbar: only where there is one to show
  const swap = seenSwap(!!seen && toolbar !== undefined)
  // A thread row takes the foot of the bubble: the reactions go under it
  // (`ThreadSlot`), the time stays alone
  const timeReactions = thread ? undefined : reactions
  const meta = (
    <Typography
      variant="caption"
      // Paler than the text, in its normal weight (Clément, 2026-11-23).
      // MUI 9 dropped the system props: Typography only knows the palette
      // keys (`textDisabled`); a path such as `text.disabled` is ignored.
      color="textDisabled"
      sx={{
        fontWeight: 400,
        ml: 'auto',
        display: 'inline-flex',
        alignItems: 'center',
        gap: 0.5,
        // Too narrow for the pin, « edited », a mark and the time on one
        // line: the row wraps between them, on the right, and none of them
        // breaks inside itself (a time on two lines, half a word)
        flexWrap: 'wrap',
        justifyContent: 'flex-end',
        whiteSpace: 'nowrap'
      }}
    >
      {isPinned ? (
        <Box
          component="span"
          role="img"
          aria-label={pinnedLabel}
          data-testid="message-pin-mark"
          sx={{ display: 'inline-flex' }}
        >
          <Icon icon={Pin} size={14} />
        </Box>
      ) : null}
      {editedLabel ? <span>{editedLabel}</span> : null}
      {beforeTime}
      {/* One item: the status never wraps away from its time */}
      <Box
        component="span"
        sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.5 }}
      >
        {time}
        {status}
      </Box>
    </Typography>
  )

  const authorName = (
    <Box sx={{ display: 'flex', alignItems: 'center', mb: 0.25, minWidth: 0 }}>
      <AuthorButton onClick={onAuthorClick} label={authorLabel}>
        <Typography
          variant="caption"
          component="div"
          noWrap
          dir="auto"
          // A capital first (D209), an id as it is (D383)
          className={capitalisedName(author)}
          sx={{
            // Figma « Bubble message »: label/medium, primary/main
            fontWeight: 500,
            letterSpacing: '0.5px',
            color: palette.primary.main
          }}
        >
          {author}
        </Typography>
      </AuthorButton>
      {botLabel ? <BotBadge label={botLabel} /> : null}
    </Box>
  )
  const body = (
    <Box
      // A message in Arabic or Hebrew reads right to left, its
      // « ! » and numbers on their side; English stays as it is
      dir="auto"
      sx={{
        typography: 'body1',
        ...messageText,
        ...(jumboEmoji ? { fontSize: 48, lineHeight: '56px' } : {}),
        overflowWrap: 'anywhere',
        flex: '1 1 auto',
        minWidth: 0,
        '& blockquote': {
          m: 0,
          pl: 1.5,
          borderLeft: 3,
          borderColor: 'divider',
          color: 'text.secondary'
        },
        // Past three levels a quote no longer moves right: 120
        // nested ones would push the text out of the bubble
        '& blockquote blockquote blockquote blockquote': {
          pl: 0,
          borderLeft: 0
        },
        // Code as in Slack: a bordered grey block that keeps every
        // space and scrolls sideways, never wraps
        '& pre, & code': {
          fontFamily:
            'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
          fontSize: '0.875em',
          backgroundColor: theme.alpha(palette.text.primary, 0.06),
          border: 1,
          borderColor: 'divider',
          borderRadius: 1
        },
        '& pre': {
          my: 0.5,
          px: 1.5,
          py: 1,
          lineHeight: 1.5,
          overflowX: 'auto',
          whiteSpace: 'pre',
          overflowWrap: 'normal',
          tabSize: 4
        },
        // Inline code an orange block, as in Slack and the composer
        '& code': {
          px: 0.5,
          py: '1px',
          color: palette.warning.main,
          backgroundColor: theme.alpha(palette.warning.main, 0.12),
          borderColor: theme.alpha(palette.warning.main, 0.4)
        },
        '& pre code': {
          p: 0,
          border: 0,
          fontSize: 'inherit',
          color: 'inherit',
          backgroundColor: 'transparent'
        },
        // dark: links stay readable on the blue of own bubbles (AA)
        '& a': {
          color: 'primary.dark',
          // Over a mark of the row of the time (`TimeMark`), whose
          // 24 px target hangs 8 px above its row, onto the last
          // line of the text: a link there takes its own click.
          // The message row is a stacking context (the paint
          // containment of `content-visibility`), so this 1 stays
          // inside the message, under the reactions and the
          // toolbar, which come later at the same level
          position: 'relative',
          zIndex: 1
        }
      }}
    >
      {content}
    </Box>
  )

  const check = selection ? (
    <Box
      component="span"
      aria-hidden
      data-testid="message-check"
      sx={{
        alignSelf: isFlat ? 'flex-start' : 'center',
        flexShrink: 0,
        width: 20,
        height: 20,
        borderRadius: '50%',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: 2,
        borderColor: selection.isChecked ? 'primary.main' : 'text.secondary',
        color: 'primary.contrastText',
        backgroundColor: selection.isChecked ? 'primary.main' : undefined
      }}
    >
      {selection.isChecked ? <Icon icon={Check} size={14} /> : null}
    </Box>
  ) : null
  const flatAvatar = isFirstOfGroup ? (
    onAuthorClick ? (
      <AuthorButton
        onClick={onAuthorClick}
        label={authorLabel}
        isRound
        isPointerOnly
      >
        {avatarNode}
      </AuthorButton>
    ) : (
      <Box data-testid="message-author" aria-hidden sx={{ display: 'flex' }}>
        {avatarNode}
      </Box>
    )
  ) : null
  const flatColumn = (
    <>
      {isFirstOfGroup ? (
        <Box
          data-testid="message-header"
          sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}
        >
          {authorName}
          {meta}
        </Box>
      ) : null}
      {quote ? (
        <ReplyQuote quote={quote} onRight={false} indent={0} isFlat isPlain />
      ) : null}
      <ShieldMark label={shieldLabel} />
      <ForwardedMark label={forwardedLabel} />
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
        {body}
        {isFirstOfGroup ? null : (
          <Box data-testid="message-time" sx={{ flexShrink: 0, pt: '2px' }}>
            {meta}
          </Box>
        )}
      </Box>
      {children}
      {reactions ? <Box sx={{ mt: 0.5 }}>{reactions}</Box> : null}
      {thread ? <Box sx={{ mt: 1 }}>{thread}</Box> : null}
      {footer ? (
        <Box sx={{ '&:empty': { display: 'none' } }}>{footer}</Box>
      ) : null}
      {seen ? (
        <Box data-message-seen sx={{ alignSelf: 'flex-end' }}>
          {seen}
        </Box>
      ) : null}
    </>
  )

  return (
    <Box
      data-testid={testId}
      id={anchorId}
      data-highlighted={isHighlighted || undefined}
      data-flat={isFlat || undefined}
      // One message at a time for the keyboard: the timeline moves the
      // focus between them with the arrows
      data-message
      role={selection ? 'checkbox' : 'article'}
      aria-checked={selection?.isChecked}
      aria-label={label ?? `${author}, ${time}`}
      tabIndex={-1}
      data-selected={selection?.isChecked ? true : undefined}
      // Capture: a link or a button inside ticks the message, nothing else
      onClickCapture={
        selection
          ? event => {
              event.preventDefault()
              event.stopPropagation()
              selection.onToggle(event.shiftKey)
            }
          : undefined
      }
      // A message being ticked has no menu of its own: a right click does
      // nothing, never the menu of the browser, whose « Save image as »
      // cannot fetch the address of the image (D759). On the row itself: its
      // content is inert, so the event never reaches the bubble
      onContextMenu={
        selection
          ? event => {
              event.preventDefault()
            }
          : undefined
      }
      onKeyDown={
        selection
          ? event => {
              if (event.key === ' ' && event.target === event.currentTarget) {
                event.preventDefault()
                selection.onToggle(event.shiftKey)
              }
            }
          : undefined
      }
      sx={{
        ...(selection && {
          cursor: 'pointer',
          '& [data-message-hover]': { userSelect: 'none' },
          ...(selection.isChecked &&
            tinted(theme.alpha(palette.primary.main, 0.08)))
        }),
        position: 'relative',
        // A soft tint, not a blue frame, marks the message reached by Tab
        '&:focus-visible': {
          outline: 'none',
          ...(!selection?.isChecked &&
            tinted(theme.alpha(palette.text.primary, 0.06)))
        },
        ...(isHighlighted && {
          ...tinted(theme.alpha(palette.warning.main, 0.12)),
          // Opacity only (D34), once, when the message is reached
          '&::after': {
            content: '""',
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            backgroundColor: theme.alpha(palette.warning.main, 0.12),
            animation: `${settling} 300ms ${EASE_OUT} both`
          }
        }),
        display: 'flex',
        gap: 1,
        alignItems: isFlat ? 'flex-start' : 'flex-end',
        flexDirection: onRight ? 'row-reverse' : 'row',
        px: 2,
        // 16 px above another author (clear of the reactions of the last
        // message), 4 px inside a group (two bubbles never touch); half of it
        // in the compact layout
        pt: isFirstOfGroup ? (isDense ? 1 : 2) : isDense ? 0.25 : 0.5,
        // A flat row is tinted whole on hover: the space between groups is
        // its margin, outside the tint, and its padding is even
        ...(isFlat && {
          pt: isDense ? 0.25 : 0.5,
          pb: isDense ? 0.25 : 0.5,
          mt: isFirstOfGroup ? (isDense ? 1 : 2) : 0
        }),
        // Off-screen messages are neither laid out nor painted: a long
        // timeline stays fluid without windowing (native, no dependency)
        ...skipOffScreen(64),
        // Containment clips what overflows: the shadow of the bubble, the
        // place of the hover and the quick reactions above its top (up to
        // 42 px out with their shadow, D781) fit in this margin (D410). Never
        // switched to `visible` on hover or focus: containment draws the
        // message on a whole pixel, without it the text moves by 1 px
        overflowClipMargin: '48px',
        // Hidden, the place of the toolbar still catches the pointer and
        // shows it; its buttons wait until it is visible
        '& [data-message-toolbar]': { opacity: 0 },
        '& [data-message-toolbar] > *': { pointerEvents: 'none' },
        // The quick row, drawn in the bubble, follows the same rules
        '& [data-message-hover-reactions]': {
          opacity: 0,
          pointerEvents: 'none'
        },
        ...swap.focus,
        [`&:focus-visible [data-message-hover-reactions], &:has(:focus-visible) [data-message-hover-reactions], &:has(${EXPANDED}) [data-message-hover-reactions]`]:
          { opacity: 1, pointerEvents: 'auto' },
        [`&:focus-visible [data-message-toolbar], &:has(:focus-visible) [data-message-toolbar], &:has(${EXPANDED}) [data-message-toolbar]`]:
          { opacity: 1 },
        [`&:focus-visible [data-message-toolbar] > *, &:has(:focus-visible) [data-message-toolbar] > *, &:has(${EXPANDED}) [data-message-toolbar] > *`]:
          { pointerEvents: 'auto' },
        // A message with a table gives the empty place of the toolbar to its
        // bubble: the toolbar leaves the flow (not `display: none`, which
        // would take its buttons from a screen reader and a keyboard) and
        // stretches over the bubble, so that it stays inside the screen
        ...(!isFlat && {
          [CANNOT_HOVER]: {
            '&:has([data-table-scroll]) [data-message-toolbar]': {
              position: 'absolute',
              // The slot sits at the foot of the bubble: the toolbar rises
              // above the time of the foot (up to 32 px with its padding),
              // inside the bubble, never on the next message
              bottom: 36,
              [onRight ? 'left' : 'right']: 0
            }
          }
        }),
        // A finger reaches the menu by a long press (D634): a tap would only
        // light a hover that stays (iOS) over a toolbar it did not see
        [CAN_HOVER]: {
          ...swap.hover,
          // The whole flat row is tinted, the toolbar at its top right
          ...(isFlat && {
            [`&:has(${HOVER})`]: tinted(theme.alpha(palette.text.primary, 0.04))
          }),
          [`&:has(${HOVER}) [data-message-toolbar]`]: { opacity: 1 },
          [`&:has(${HOVER}) [data-message-toolbar] > *`]: {
            pointerEvents: 'auto'
          },
          [`&:has(${HOVER}) [data-message-hover-reactions]`]: {
            opacity: 1,
            pointerEvents: 'auto'
          },
          // The pointer on an image of an album: that tile shows its own
          // menu, the bubble's rows wait (never two toolbars at once)
          [`&:has(${HOVER}):has([data-testid="album-tile"]:hover) [data-message-toolbar]`]:
            { opacity: 0 },
          [`&:has(${HOVER}):has([data-testid="album-tile"]:hover) [data-message-toolbar] > *`]:
            { pointerEvents: 'none' },
          [`&:has(${HOVER}):has([data-testid="album-tile"]:hover) [data-message-hover-reactions]`]:
            { opacity: 0, pointerEvents: 'none' }
        }
      }}
    >
      <Box
        data-message-hover
        data-testid="message-hover"
        // A checkbox holds no control: links and buttons are off
        inert={selection ? true : undefined}
        // A right click on the message opens the menu of its « … » under the
        // pointer (D171, D234); a text selected before the click keeps the
        // menu of the browser, a link with a menu of its own (a phone number)
        // keeps that one; an event from a portal (the viewer, a menu) keeps
        // the browser menu
        {...menuAtPointer}
        sx={{
          display: 'flex',
          gap: 1,
          alignItems: isFlat ? 'flex-start' : 'flex-end',
          flexDirection: onRight ? 'row-reverse' : 'row',
          minWidth: 0,
          // The avatar, the bubble, its « … » and its reactions, with a
          // margin that leaves the layout as it is
          maxWidth: isFlat
            ? 'none'
            : `calc(min(75%, 520px) + ${String(AVATAR_SIZE + TOOLBAR_SIZE * 3 + 40)}px)`,
          // A table must not be scrolled to be understood: a message that
          // holds one may take the whole column (its box still scrolls a
          // table wider than that). Pure CSS: no layout read in JS on the
          // hot path of the timeline
          // (the row is 24 px wider than its column, its margins being -12 px)
          '&:has([data-table-scroll])': {
            maxWidth: isFlat ? 'none' : 'calc(100% + 24px)'
          },
          // Wide on the sides, short above and below: never over the message
          // before it (4 px apart inside a group)
          px: 1.5,
          py: 0.5,
          mx: -1.5,
          my: -0.5,
          borderRadius: '16px',
          // The quick reactions of the hover sit above its top right
          position: 'relative',
          // A flat row: the whole width, the tint of the row all around
          ...(isFlat && { flex: 1, px: 0, py: 0, mx: 0, my: 0 }),
          // A long press opens the menu, « Copy » included: no callout nor
          // selection of the browser under the finger (as a room row, D478)
          [CANNOT_HOVER]: { WebkitTouchCallout: 'none', userSelect: 'none' }
        }}
      >
        {isFlat ? (
          <FlatRow
            check={check}
            avatar={flatAvatar}
            avatarSize={AVATAR_SIZE}
            columnRef={bubbleRef}
            slot={
              <ToolbarSlot
                toolbar={toolbar}
                onRight={false}
                seen={undefined}
                floating={FLOATING}
              />
            }
          >
            {flatColumn}
          </FlatRow>
        ) : (
          <>
            {check}
            <Box
              sx={{
                maxWidth: '100%',
                minWidth: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: onRight ? 'flex-end' : 'flex-start',
                gap: 0.5
              }}
            >
              {quote ? (
                <ReplyQuote
                  quote={quote}
                  onRight={onRight}
                  // Past the place of the avatar
                  indent={onRight ? 0 : AVATAR_SIZE + AVATAR_GAP}
                  isFlat={!!jumboEmoji}
                />
              ) : null}
              {/* The avatar and the « … » stand at the foot of the bubble, never
                of its reactions */}
              <Box
                sx={{
                  display: 'flex',
                  // The avatar close to its bubble, as in Messenger
                  gap: `${String(AVATAR_GAP)}px`,
                  alignItems: 'flex-end',
                  flexDirection: onRight ? 'row-reverse' : 'row',
                  maxWidth: '100%',
                  minWidth: 0,
                  // The place of the reactions hanging 12 px under the bubble,
                  // and 4 px under them: the next message stays clear
                  mb: reactions ? '16px' : undefined
                }}
              >
                {onRight ? null : showsAvatar ? (
                  <AuthorButton
                    onClick={onAuthorClick}
                    label={authorLabel}
                    isRound
                    isPointerOnly
                  >
                    {avatar ?? <NameAvatar size={AVATAR_SIZE} name={author} />}
                  </AuthorButton>
                ) : (
                  <Box sx={{ width: AVATAR_SIZE, flexShrink: 0 }} />
                )}
                <Box
                  data-testid="message-bubble"
                  ref={bubbleRef}
                  sx={{
                    position: 'relative',
                    maxWidth: '100%',
                    minWidth: 0,
                    // The compact layout tightens the space between messages, not
                    // inside them: the text keeps its margin in the bubble (Figma: 16 px)
                    px: 2,
                    // The same with or without reactions: they sit beside the
                    // time, never under it (`MessageFoot`)
                    pt: isDense ? 0.75 : 1,
                    pb: isDense ? 0.75 : 1,
                    borderRadius: `${String(BUBBLE_RADIUS)}px`,
                    // The ring of the faces of the thread row takes it
                    '--bubble-color': bubbleColor,
                    backgroundColor: jumboEmoji ? 'transparent' : bubbleColor,
                    boxShadow: jumboEmoji
                      ? 'none'
                      : '0 1px 1px rgba(0, 0, 0, 0.1)',
                    ...underQuote,
                    // Inside Twake Space the page is that paper too: a line sets
                    // the bubble of someone else apart, as its tiles and cards
                    ...(isOwn || jumboEmoji
                      ? {}
                      : {
                          'html[data-embedded] &': {
                            outline: `1px solid ${palette.divider}`,
                            outlineOffset: '-1px',
                            boxShadow: 'none'
                          }
                        })
                  }}
                >
                  {quote && !jumboEmoji ? <QuoteGap /> : null}
                  {/* On the last bubble of a group, beside the avatar, as
                      Twake Chat mobile (D519) */}
                  {isLastOfGroup && !jumboEmoji ? (
                    <BubbleTail color={bubbleColor} onRight={onRight} />
                  ) : null}
                  {showsAuthor ? authorName : null}
                  <ShieldMark label={shieldLabel} />
                  <ForwardedMark label={forwardedLabel} />
                  {/* The time always on its own line under the text, on the
                      right (its `ml: auto`), a one-word message too (Clément,
                      2026-11-23) */}
                  <Box
                    sx={
                      isBeside
                        ? {
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            columnGap: 1
                          }
                        : { display: 'flex', flexDirection: 'column' }
                    }
                  >
                    {body}
                    {isBeside ? (
                      meta
                    ) : hasBottomRow ? null : (
                      <MessageFoot reactions={timeReactions} isDense={isDense}>
                        {meta}
                      </MessageFoot>
                    )}
                  </Box>
                  {children}
                  {hasBottomRow ? (
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        mt: 0.5
                      }}
                    >
                      <MessageFoot reactions={timeReactions} isDense={isDense}>
                        {meta}
                      </MessageFoot>
                    </Box>
                  ) : null}
                  {thread ? (
                    <ThreadSlot isDense={isDense} reactions={reactions}>
                      {thread}
                    </ThreadSlot>
                  ) : null}
                </Box>
                <ToolbarSlot toolbar={toolbar} seen={seen} onRight={onRight} />
              </Box>
              {footer ? (
                <Box
                  sx={{
                    // Under the bubble, past the place of the avatar
                    ml: onRight ? 0 : `${String(AVATAR_SIZE + AVATAR_GAP)}px`,
                    // No reaction: no box, no gap
                    '&:empty': { display: 'none' }
                  }}
                >
                  {footer}
                </Box>
              ) : null}
            </Box>
          </>
        )}
      </Box>
    </Box>
  )
}

/** The slot of a bubble stays in the flow, as drawn. */
const IN_FLOW = { slot: {}, toolbar: {} }

/**
 * A flat row: the slot at the top right of the row, out of the flow, over its
 * time (the quick reactions of the hover stand above the row), and the toolbar
 * on its own paper so that it reads over the time.
 */
const FLOATING = {
  slot: { ml: 0, position: 'absolute', top: 4, right: 0, zIndex: 1 },
  toolbar: {
    backgroundColor: 'background.paper',
    borderRadius: '20px',
    boxShadow: 2
  }
}

/** The seen avatars of a short screen, in the slot of the toolbar. */
const SEEN = '[data-message-seen]'

/**
 * The rules that hide the seen avatars where the toolbar shows (hover, focus,
 * a menu open), with the same selectors; the pointer on a tile of an album
 * hides the toolbar, so it shows them. Opacity only, no transition: both
 * sit in one cell, the swap shifts nothing. Empty without a toolbar to
 * swap with: the avatars then stay.
 */
function seenSwap(isSwapped: boolean): { focus: object; hover: object } {
  if (!isSwapped) return { focus: {}, hover: {} }
  return {
    focus: {
      [`&:focus-visible ${SEEN}, &:has(:focus-visible) ${SEEN}, &:has(${EXPANDED}) ${SEEN}`]:
        { opacity: 0 }
    },
    hover: {
      [`&:has(${HOVER}) ${SEEN}`]: { opacity: 0 },
      [`&:has(${HOVER}):has([data-testid="album-tile"]:hover) ${SEEN}`]: {
        opacity: 1
      }
    }
  }
}

/**
 * The place at the foot of the bubble, on the side of the middle of the pane,
 * inside the highlight of the message: the toolbar, and on a short screen the
 * seen avatars in the same grid cell, so the slot is as wide as the wider and
 * nothing moves when one replaces the other (`seenSwap`).
 *
 * Used by: `MessageBubbleView`.
 */
function ToolbarSlot({
  toolbar,
  seen,
  onRight,
  floating = IN_FLOW
}: {
  toolbar: ReactNode
  seen: ReactNode
  onRight: boolean
  /** A flat row: the slot and its toolbar float at the top right of the row. */
  floating?: { slot: object; toolbar: object }
}): ReactElement | null {
  if (toolbar === undefined && !seen) return null
  return (
    <Box
      sx={{
        flexShrink: 0,
        // The place of a toolbar that leaves the flow (message with a table)
        position: 'relative',
        // 8 px from the bubble, as before the avatar came closer
        [onRight ? 'mr' : 'ml']: `${String(8 - AVATAR_GAP)}px`,
        // A flat row: at the top right of the row, out of the flow, over the
        // time; the quick reactions of the hover stand above the row
        ...floating.slot,
        display: 'grid',
        alignItems: 'center',
        justifyItems: 'center'
      }}
    >
      {seen ? (
        <Box
          data-message-seen
          // On the side of the bubble, not the middle of the slot; where a
          // toolbar shares the slot it gets the pointer, else the tooltip works
          sx={{
            gridArea: '1 / 1',
            justifySelf: onRight ? 'end' : 'start',
            ...(toolbar === undefined ? {} : { pointerEvents: 'none' }),
            '&& > *': { mt: 0 }
          }}
        >
          {seen}
        </Box>
      ) : null}
      {toolbar === undefined ? null : (
        <Box
          data-message-toolbar
          data-testid="message-toolbar"
          sx={{
            gridArea: '1 / 1',
            minWidth: TOOLBAR_SIZE,
            display: 'flex',
            // In a row, so that a short message keeps its height: the
            // quick action against the bubble, the « … » past it
            flexDirection: onRight ? 'row-reverse' : 'row',
            alignItems: 'center',
            justifyContent: 'center',
            ...floating.toolbar
          }}
        >
          {toolbar}
        </Box>
      )}
    </Box>
  )
}

/**
 * The place of the thread row: out to the edges of the bubble (its 16 px of
 * padding), down to its foot, so that the line above the row runs across it.
 *
 * How it works: with reactions, the row stops at the padding of the bubble
 * and the reactions follow in a row of their own (`MessageFoot` without the
 * time), hanging 12 px under the bubble: the band of the bubble left under
 * the thread row (a 24 px pill less those 12 px) keeps the pill off the faces
 * of the row (D800). The bubble widens to hold the pills.
 *
 * Used by: `MessageBubbleView`, when the message is the root of a thread.
 */
function ThreadSlot({
  isDense,
  reactions,
  children
}: {
  isDense: boolean
  reactions: ReactNode
  children: ReactNode
}): ReactElement {
  return (
    <>
      <Box
        sx={{
          mt: 1,
          mx: -2,
          mb: reactions ? 0 : isDense ? -0.75 : -1,
          // The hover of the row stays inside the round foot of the bubble;
          // square where the band of the reactions lies under it
          overflow: 'hidden',
          borderRadius: reactions ? 0 : '0 0 16px 16px'
        }}
      >
        {children}
      </Box>
      <MessageFoot reactions={reactions} isDense={isDense} />
    </>
  )
}

/**
 * The last row of a bubble: the time alone, or, once the message has
 * reactions, the reactions on the left and the time on the right (Clément,
 * 2026-11-25, updates D746); under a thread row, the reactions alone.
 *
 * How it works: the reactions stay in the flow of a flex row, so the bubble
 * widens to hold them beside the time and they never cover it. A negative
 * bottom margin (the padding of the bubble plus 12 px) lets them hang 12 px
 * under the edge of the bubble without making the row taller; the row of the
 * bubble keeps that place under it. Too narrow for both, the row wraps in
 * reverse: the reactions stay at the bottom, the time goes above them.
 *
 * Used by: `MessageBubbleView`, under the text, or under an image or a poll;
 * `ThreadSlot`, under the thread row.
 */
function MessageFoot({
  reactions,
  isDense,
  children: meta
}: {
  reactions: ReactNode
  isDense: boolean
  children?: ReactElement
}): ReactElement | null {
  const theme = useTheme()
  if (!reactions) return meta ?? null
  return (
    <Box
      sx={{
        display: 'flex',
        flexWrap: 'wrap-reverse',
        // wrap-reverse swaps the cross axis: flex-start is the bottom of the
        // row, where the time and the hanging reactions line up
        alignItems: 'flex-start',
        columnGap: 1,
        // Under an image, the whole width of the bubble: the time on its right
        flexGrow: 1
      }}
    >
      <Box
        sx={{
          // 12 px in from the corner of the bubble (its padding is 16 px)
          ml: '-4px',
          mb: `calc(${theme.spacing(isDense ? 0.75 : 1)} * -1 - 12px)`,
          position: 'relative',
          zIndex: 1,
          // A long row of reactions wraps inside the bubble
          minWidth: 0
        }}
      >
        {reactions}
      </Box>
      {meta}
    </Box>
  )
}

/**
 * The tail at the foot of the last bubble of a group, towards its author
 * (Figma « bubbletail », node 43850:6309): the colour of the bubble.
 */
function BubbleTail({
  color,
  onRight
}: {
  color: string
  onRight: boolean
}): ReactElement {
  return (
    <Box
      component="svg"
      aria-hidden
      data-testid="bubble-tail"
      viewBox="0 0 14.676 18.3449"
      sx={{
        position: 'absolute',
        bottom: '-0.34px',
        width: 14.676,
        height: 18.345,
        color,
        filter: 'drop-shadow(0 1px 0.5px rgba(0, 0, 0, 0.1))',
        ...(onRight
          ? { right: '-6.68px' }
          : { left: '-6.68px', transform: 'scaleX(-1)' })
      }}
    >
      <path
        d="M13.6503 17.2815C9.1012 12.3801 7.68963 8.15483 7.3996 2.58979C7.36601 1.9454 6.46811 1.73973 6.17954 2.31688L0.224192 14.2276C0.0938342 14.4883 0.164765 14.8061 0.401949 14.9756C4.23971 17.7172 9.54675 18.24 13.2002 18.3284C13.7449 18.3416 14.0209 17.6808 13.6503 17.2815Z"
        fill="currentColor"
      />
    </Box>
  )
}
