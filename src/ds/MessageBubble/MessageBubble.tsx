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

import { Box, keyframes, useTheme } from '@linagora/twake-mui'

import { TILE_MORE } from '@/ds/AlbumGrid/AlbumGrid'
import { useShort } from '@/ds/Density/Density'
import {
  HoverReactionsHost,
  moveAmongButtons
} from '@/ds/MessageToolbar/MessageToolbar'
import { NameAvatar } from '@/ds/NameAvatar/NameAvatar'
import { useMenuAtPointer } from '@/ds/menuAtPointer'
import { messageText } from '@/ds/text'

import { CAN_HOVER, CANNOT_HOVER } from '../hover'
import { EASE_OUT } from '../motion'
import { skipOffScreen } from '../skipOffScreen'
import { AuthorButton } from './AuthorButton'
import {
  FlatAvatar,
  FlatColumn,
  FlatRow,
  ROW_PADDING_PX,
  hoverLayoutSx,
  rowLayoutSx
} from './FlatRow'
import { ForwardedMark, ShieldMark } from './ForwardedMark'
import { AuthorName, MessageMeta } from './MessageParts'
import {
  BUBBLE_RADIUS,
  QuoteGap,
  ReplyQuote,
  bubbleUnderQuote,
  type Quote
} from './ReplyQuote'
import { SelectionCheck } from './SelectionCheck'
import { useLazyToolbar } from './useLazyToolbar'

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
  /**
   * Drawn with no bubble as a jumbo emoji is (transparent, no shadow, no
   * tail), at the normal text size: a card with its own surface (D769).
   */
  isBubbleless?: boolean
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
  /** Its context menu is open: a soft tint shows which message it acts on. */
  isMenuOpen?: boolean
  /**
   * Makes the avatar and the name buttons that open the profile of the
   * author; `authorLabel` names them (« View the profile of Pierre »).
   */
  onAuthorClick?: () => void
  authorLabel?: string
  /** « Bot », beside the name of an author that is one. */
  botLabel?: string | null
  /** Beside the name of the author: the emoji of their status. */
  authorMark?: ReactNode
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
   * What fills the place of `toolbar` while the message is not engaged with
   * (the pointer on it, the keyboard on or in it, a menu of the toolbar open):
   * the toolbar is mounted then and not before, so that a long timeline
   * carries one at most. Of the same size as the toolbar, so that nothing
   * moves when it comes. Absent: the toolbar is always mounted.
   */
  idleToolbar?: ReactNode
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
   * The message has text of its own (false: an attachment alone). Defaults to
   * whether `content` is set, so an empty caption counts as no text.
   */
  hasText?: boolean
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
  isBubbleless = false,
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
  isMenuOpen = false,
  onAuthorClick,
  authorLabel,
  botLabel,
  authorMark,
  quote,
  forwardedLabel,
  shieldLabel,
  editedLabel,
  beforeTime,
  toolbar,
  idleToolbar,
  seen,
  reactions,
  isPinned = false,
  pinnedLabel,
  footer,
  children,
  hasText = Boolean(content),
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
  const lazy = useLazyToolbar(toolbar, idleToolbar)
  // A right click with no hover before mounts the toolbar, whose « … » opens
  // the menu: the toolbar must be there when the menu is looked for
  const menuAtPointer = useMenuAtPointer(root => {
    lazy.ensure()
    return findMore(root)
  })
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
  // A jumbo emoji and a card share the bubble-less look; only the emoji is big
  const hasNoBubble = !!jumboEmoji || isBubbleless
  const underQuote = bubbleUnderQuote(theme, !!quote, hasNoBubble)
  // The avatars give way to the toolbar: only where there is one to show
  const swap = seenSwap(!!seen && toolbar !== undefined)
  // A thread row takes the foot of the bubble: the reactions go under it
  // (`ThreadSlot`), the time stays alone
  const timeReactions = thread ? undefined : reactions
  const meta = (
    <MessageMeta
      isPinned={isPinned}
      pinnedLabel={pinnedLabel}
      editedLabel={editedLabel}
      beforeTime={beforeTime}
      time={time}
      // Flat: the status stands at the end of the text line (FlatColumn)
      status={isFlat ? null : status}
      isSecondary={isFlat}
    />
  )
  // A following flat row has no time: the marks go after the text
  const splitsMeta = isFlat && !isFirstOfGroup
  const hasMarks = [isPinned, editedLabel, beforeTime].some(Boolean)
  const marks =
    splitsMeta && hasMarks ? (
      <MessageMeta
        isPinned={isPinned}
        pinnedLabel={pinnedLabel}
        editedLabel={editedLabel}
        beforeTime={beforeTime}
        time={null}
        status={null}
        isTrailing
      />
    ) : null
  const authorName = (
    <AuthorName
      author={author}
      authorLabel={authorLabel}
      botLabel={botLabel}
      authorMark={authorMark}
      onAuthorClick={onAuthorClick}
      isFlat={isFlat}
    />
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

  const check = <SelectionCheck selection={selection} isFlat={isFlat} />
  return (
    <Box
      data-testid={testId}
      id={anchorId}
      data-highlighted={isHighlighted || undefined}
      data-menu-open={isMenuOpen || undefined}
      data-flat={isFlat || undefined}
      // One message at a time for the keyboard: the timeline moves the
      // focus between them with the arrows
      data-message
      role={selection ? 'checkbox' : 'article'}
      aria-checked={selection?.isChecked}
      aria-label={label ?? `${author}, ${time}`}
      tabIndex={-1}
      ref={lazy.rowRef}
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
      // content is inert, so the event never reaches the bubble. Otherwise a
      // right click on the message opens the menu of its « … » under the
      // pointer (D171, D234); a text selected before the click keeps the
      // menu of the browser, a link with a menu of its own (a phone number)
      // keeps that one; an event from a portal (the viewer, a menu) keeps
      // the browser menu. On the row, so that the whole message answers
      onMouseDownCapture={menuAtPointer.onMouseDownCapture}
      onContextMenu={
        selection
          ? event => {
              event.preventDefault()
            }
          : menuAtPointer.onContextMenu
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
        ...(isMenuOpen && tinted(theme.alpha(palette.text.primary, 0.08))),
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
        flexDirection: onRight ? 'row-reverse' : 'row',
        px: `${String(ROW_PADDING_PX)}px`,
        // 16 px above another author (clear of the reactions of the last
        // message), 4 px inside a group (two bubbles never touch); half of it
        // in the compact layout
        pt: isFirstOfGroup ? (isDense ? 1 : 2) : isDense ? 0.25 : 0.5,
        // A flat row is tinted whole on hover: the space between groups is
        // its margin, outside the tint, and its padding is even
        ...rowLayoutSx(isFlat, isDense, isFirstOfGroup),
        // Off-screen messages are neither laid out nor painted: a long
        // timeline stays fluid without windowing (native, no dependency).
        // Containment clips what overflows: the shadow of the bubble, the
        // place of the hover and the quick reactions above its top (up to
        // 42 px out with their shadow, D781) fit in the 48 px margin (D410).
        // Never switched to `visible` on hover or focus: containment draws
        // the message on a whole pixel, without it the text moves by 1 px.
        // WebKit has no `overflow-clip-margin`: `skipOffScreen` handles it.
        ...skipOffScreen(64, '48px'),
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
          // The whole flat row is tinted, the toolbar at the top right of its content column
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
        sx={{
          display: 'flex',
          gap: 1,
          flexDirection: onRight ? 'row-reverse' : 'row',
          minWidth: 0,
          // Wide on the sides, short above and below: never over the message
          // before it (4 px apart inside a group)
          px: 1.5,
          py: 0.5,
          mx: -1.5,
          my: -0.5,
          // After the margins, so that a flat row's own values win
          // The avatar, the bubble, its « … » and its reactions, with a
          // margin that leaves the layout as it is
          ...hoverLayoutSx(
            isFlat,
            `calc(min(75%, 520px) + ${String(AVATAR_SIZE + TOOLBAR_SIZE * 3 + 40)}px)`
          ),
          borderRadius: '16px',
          // The quick reactions of the hover sit above its top right
          position: 'relative',
          // A long press opens the menu, « Copy » included: no callout nor
          // selection of the browser under the finger (as a room row, D478)
          [CANNOT_HOVER]: { WebkitTouchCallout: 'none', userSelect: 'none' }
        }}
      >
        {isFlat ? (
          <FlatRow
            check={check}
            avatar={
              <FlatAvatar
                isFirstOfGroup={isFirstOfGroup}
                avatar={avatarNode}
                onAuthorClick={onAuthorClick}
                authorLabel={authorLabel}
              />
            }
            avatarSize={AVATAR_SIZE}
            hasQuote={!!quote}
            slot={
              <ToolbarSlot
                toolbar={lazy.slot}
                onRight={false}
                seen={undefined}
                floating={FLOATING}
                reactionsRef={bubbleRef}
              />
            }
          >
            <FlatColumn
              isFirstOfGroup={isFirstOfGroup}
              authorName={authorName}
              meta={meta}
              marks={marks}
              body={body}
              quote={quote}
              shieldLabel={shieldLabel}
              forwardedLabel={forwardedLabel}
              reactions={reactions}
              thread={thread}
              footer={footer}
              seen={seen}
              status={status}
              hasText={hasText}
              avatarSize={AVATAR_SIZE}
            >
              {children}
            </FlatColumn>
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
                  isFlat={hasNoBubble}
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
                    backgroundColor: hasNoBubble ? 'transparent' : bubbleColor,
                    boxShadow: hasNoBubble
                      ? 'none'
                      : '0 1px 1px rgba(0, 0, 0, 0.1)',
                    ...underQuote,
                    // Inside Twake Space the page is that paper too: a line sets
                    // the bubble of someone else apart, as its tiles and cards
                    ...(isOwn || hasNoBubble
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
                  {quote && !hasNoBubble ? <QuoteGap /> : null}
                  {/* On the last bubble of a group, beside the avatar, as
                      Twake Chat mobile (D519) */}
                  {isLastOfGroup && !hasNoBubble ? (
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
                <ToolbarSlot
                  toolbar={lazy.slot}
                  seen={seen}
                  onRight={onRight}
                />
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
 * A flat row: one strip above the top right of the row, out of the flow, its
 * foot on the top edge of the row (no gap, so the hover holds on the way up):
 * it covers neither the time nor the text. The quick reactions stand at its
 * left (`reactionsRef`), the toolbar on its own paper.
 */
const FLOATING = {
  slot: { ml: 0, position: 'absolute', bottom: '100%', right: 0, zIndex: 1 },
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
  floating = IN_FLOW,
  reactionsRef
}: {
  toolbar: ReactNode
  seen: ReactNode
  onRight: boolean
  /** A flat row: the slot and its toolbar float at the top right of its content column. */
  floating?: { slot: object; toolbar: object }
  /** A flat row: the box the quick reactions of the hover are drawn in, at the
   * start of the toolbar (`HoverReactionsHost`). */
  reactionsRef?: RefObject<HTMLElement | null>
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
      {reactionsRef ? (
        <Box
          ref={reactionsRef}
          sx={{
            position: 'absolute',
            bottom: 0,
            right: 'calc(100% + 4px)',
            // The quick row stands on the foot of the strip, not above it, and
            // grows to the left from this anchor, whatever its `align`
            '& [data-message-hover-reactions]': {
              bottom: 0,
              left: 'auto',
              right: 0,
              justifySelf: 'auto'
            }
          }}
        />
      ) : null}
      <SeenCell
        seen={seen}
        onRight={onRight}
        hasToolbar={toolbar !== undefined}
      />
      {toolbar === undefined ? null : (
        <Box
          data-message-toolbar
          data-testid="message-toolbar"
          onKeyDown={moveAmongButtons}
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
 * The seen avatars of a short screen, in the grid cell of the toolbar slot.
 *
 * Used by: `ToolbarSlot`.
 */
function SeenCell({
  seen,
  onRight,
  hasToolbar
}: {
  seen: ReactNode
  onRight: boolean
  hasToolbar: boolean
}): ReactElement | null {
  if (!seen) return null
  return (
    <Box
      data-message-seen
      // On the side of the bubble, not the middle of the slot; where a
      // toolbar shares the slot it gets the pointer, else the tooltip works
      sx={{
        gridArea: '1 / 1',
        justifySelf: onRight ? 'end' : 'start',
        ...(hasToolbar ? { pointerEvents: 'none' } : {}),
        '&& > *': { mt: 0 }
      }}
    >
      {seen}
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
