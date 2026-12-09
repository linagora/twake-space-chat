// Local design system: the frame of a message in « All on the left » (Clément,
// 2026-12-04): a flat row, as in Slack and Element, with no bubble.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

import { CAN_HOVER } from '@/ds/hover'

import { AuthorButton } from './AuthorButton'
import { FlatReplyQuote, quoteOffset } from './FlatReplyQuote'
import { ForwardedMark, ShieldMark } from './ForwardedMark'
import { type Quote } from './ReplyQuote'

/**
 * Side padding of a message row and gap between the avatar column and the
 * content of a flat row, in px. Both feed the `sx` of the row and of
 * `FlatRow`, and `flatContentEdge`, so they cannot drift apart. (The theme
 * spacing unit is MUI's default 8 px: twake-mui sets none, see
 * `@mui/system/createTheme/createSpacing.js`.)
 */
export const ROW_PADDING_PX = 16
const AVATAR_GAP_PX = 8
/**
 * Widest the content column of a flat row grows, in px: past it a line of text
 * is too long to read, on a wide screen. The tint of the row hover stays full
 * width.
 */
export const FLAT_CONTENT_MAX_PX = 900

/**
 * Left edge of the content of a flat row, in px: the row padding, the avatar
 * column and the gap.
 *
 * Used by: `OutgoingAttachment`, to start an uploading picture where the sent
 * one will stand.
 */
export function flatContentEdge(avatarSize: number): number {
  return ROW_PADDING_PX + avatarSize + AVATAR_GAP_PX
}

/**
 * The frame of a flat row: the avatar column on the left, then one column
 * that holds everything else (header, quote, text, attachments, reactions,
 * footer), so that all of it starts at the same left edge.
 *
 * How it works: a flex row that grows over the whole width, so the column
 * (and every time in it) ends at the same right edge on every row. The toolbar
 * `slot` is absolute above the top right of the row, so it adds no width.
 *
 * Used by: `MessageBubbleView`, when `isAllLeft`.
 *
 * @param check The tick of the selection mode, if any.
 * @param avatar The avatar of the first message of a group; none under it.
 * @param slot The toolbar slot, placed by the slot itself.
 * @param gutterTime The time of a message that has no header (not the first of
 * its group): drawn in the avatar column, right-aligned, on hover or focus of
 * the row only, as Slack does. Touch screens have no hover: it shows always.
 * @param hasQuote A reply: its line stands above the header, so the avatar
 * goes down by the height of that line, to stay beside the header.
 */
export function FlatRow({
  check,
  avatar,
  slot,
  avatarSize,
  gutterTime,
  hasQuote,
  children
}: {
  check: ReactNode
  avatar: ReactNode
  slot: ReactNode
  avatarSize: number
  gutterTime: ReactNode
  hasQuote: boolean
  children: ReactNode
}): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        flexGrow: 1,
        gap: `${String(AVATAR_GAP_PX)}px`,
        minWidth: 0,
        alignItems: 'flex-start'
      }}
    >
      {check}
      <Box
        sx={{
          position: 'relative',
          width: avatarSize,
          flexShrink: 0,
          ...(hasQuote && { mt: quoteOffset })
        }}
      >
        {avatar}
        {gutterTime ? (
          <Box
            data-testid="message-time"
            sx={{
              position: 'absolute',
              top: 0,
              right: 0,
              pt: '2px',
              whiteSpace: 'nowrap',
              // 10 px: "09:33" fits the 32 px column, not 12 px
              '& > *': { fontSize: '10px' },
              // Hidden where a pointer can hover (shown by the row hover or
              // the keyboard inside it), always shown on a touch screen
              [CAN_HOVER]: {
                opacity: 0,
                '[data-message-hover]:hover &, [data-message]:focus-within &': {
                  opacity: 1
                }
              }
            }}
          >
            {gutterTime}
          </Box>
        ) : null}
      </Box>
      <Box
        sx={{
          position: 'relative',
          flex: '1 1 auto',
          minWidth: 0,
          maxWidth: `${String(FLAT_CONTENT_MAX_PX)}px`,
          display: 'flex',
          flexDirection: 'column',
          gap: 0.5
        }}
      >
        {children}
      </Box>
      {slot}
    </Box>
  )
}

/**
 * The avatar of the first message of a group in a flat row; nothing under it.
 *
 * How it works: a button that opens the author when there is a handler (taken
 * out of the tab order, the name of the header is the keyboard stop), else an
 * inert box.
 *
 * Used by: `MessageBubbleView`, when `isAllLeft`.
 */
export function FlatAvatar({
  isFirstOfGroup,
  avatar,
  onAuthorClick,
  authorLabel
}: {
  isFirstOfGroup: boolean
  avatar: ReactNode
  onAuthorClick: (() => void) | undefined
  authorLabel: string | undefined
}): ReactElement | null {
  if (!isFirstOfGroup) return null
  if (!onAuthorClick) {
    return (
      <Box data-testid="message-author" aria-hidden sx={{ display: 'flex' }}>
        {avatar}
      </Box>
    )
  }
  return (
    <AuthorButton
      onClick={onAuthorClick}
      label={authorLabel}
      isRound
      isPointerOnly
    >
      {avatar}
    </AuthorButton>
  )
}

/**
 * What a flat row holds in its one column: the quote of a reply (its recall
 * line, above everything), the header (name and time) of the first message of
 * a group, the marks, the text, then the children,
 * reactions, thread, and one last line: the status (read ticks) of an own
 * message, the footer and the seen avatars, aligned left.
 *
 * How it works: plain children of `FlatRow`'s column. Under the first message
 * the time is in the header, right after the name; the following ones have
 * none here: their time is in the avatar column (`FlatRow`'s `gutterTime`).
 *
 * Used by: `MessageBubbleView`, when `isAllLeft`.
 */
export function FlatColumn({
  isFirstOfGroup,
  authorName,
  meta,
  marks,
  body,
  quote,
  shieldLabel,
  forwardedLabel,
  reactions,
  thread,
  footer,
  seen,
  status,
  avatarSize,
  children
}: {
  isFirstOfGroup: boolean
  authorName: ReactNode
  meta: ReactNode
  marks: ReactNode
  body: ReactNode
  quote: Quote | null | undefined
  shieldLabel: string | null | undefined
  forwardedLabel: string | null | undefined
  reactions: ReactNode
  thread: ReactNode
  footer: ReactNode
  seen: ReactNode
  status: ReactNode
  avatarSize: number
  children: ReactNode
}): ReactElement {
  return (
    <>
      {quote ? (
        <FlatReplyQuote
          quote={quote}
          avatarSize={avatarSize}
          gap={AVATAR_GAP_PX}
          hasAvatar={isFirstOfGroup}
        />
      ) : null}
      {isFirstOfGroup ? (
        <Box
          data-testid="message-header"
          sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}
        >
          {authorName}
          {/* Right after the name; a block box, so that the auto margin of the
            time has no room to push it to the edge */}
          <Box sx={{ flexShrink: 0 }}>{meta}</Box>
        </Box>
      ) : null}
      <ShieldMark label={shieldLabel} />
      <ForwardedMark label={forwardedLabel} />
      {marks ? (
        // The marks stand right after the text, wrapping under it when the
        // text fills the line; the text keeps its natural width here
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'baseline',
            columnGap: 1,
            minWidth: 0,
            '& > [dir]': { flex: '0 1 auto' }
          }}
        >
          {body}
          {marks}
        </Box>
      ) : (
        // Its own block, so that the status line below is no sibling of the text
        <Box sx={{ minWidth: 0 }}>{body}</Box>
      )}
      {children}
      {reactions ? <Box sx={{ mt: 0.5 }}>{reactions}</Box> : null}
      {thread ? <Box sx={{ mt: 1 }}>{thread}</Box> : null}
      {status || footer || seen ? (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-start',
            columnGap: 1
          }}
        >
          {status}
          {footer}
          {seen ? <Box data-message-seen>{seen}</Box> : null}
        </Box>
      ) : null}
    </>
  )
}

/**
 * The style of the row of a message that differs in a flat row: items at the
 * top, the whole row tinted on hover so its padding is even, and the space
 * between groups is its margin, outside the tint.
 *
 * Used by: `MessageBubbleView` (the row, an outer `Box`).
 */
export function rowLayoutSx(
  isFlat: boolean,
  isDense: boolean,
  isFirstOfGroup: boolean
): object {
  if (!isFlat) return { alignItems: 'flex-end' }
  return {
    alignItems: 'flex-start',
    pt: isDense ? 0.25 : 0.5,
    pb: isDense ? 0.25 : 0.5,
    mt: isFirstOfGroup ? (isDense ? 1 : 2) : 0
  }
}

/**
 * The style of the hover box that differs in a flat row: the whole width, no
 * negative margin (the tint of the row is all around), items at the top.
 *
 * @param bubbleWidth The `maxWidth` of a bubble and its avatar, « … » and reactions.
 *
 * Used by: `MessageBubbleView` (the box `data-message-hover`).
 */
export function hoverLayoutSx(isFlat: boolean, bubbleWidth: string): object {
  if (isFlat) {
    return {
      alignItems: 'flex-start',
      maxWidth: 'none',
      '&:has([data-table-scroll])': { maxWidth: 'none' },
      flex: 1,
      px: 0,
      py: 0,
      mx: 0,
      my: 0
    }
  }
  return {
    alignItems: 'flex-end',
    maxWidth: bubbleWidth,
    // A table must not be scrolled to be understood: a message that holds one
    // may take the whole column (the row is 24 px wider than its column, its
    // margins being -12 px)
    '&:has([data-table-scroll])': { maxWidth: 'calc(100% + 24px)' }
  }
}
