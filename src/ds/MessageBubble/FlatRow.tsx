// Local design system: the frame of a message in « All on the left » (Clément,
// 2026-12-04): a flat row, as in Slack and Element, with no bubble.
import { type ReactElement, type ReactNode } from 'react'

import { Box } from '@linagora/twake-mui'

import { messageText } from '../text'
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
// 16 px: designer request, 2026-12-10 (was 8, from Figma)
const AVATAR_GAP_PX = 16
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
 * `slot` is the last child of the content column and absolute above its top
 * right (so it follows the 900 px edge, not the row), so it adds no width.
 *
 * Used by: `MessageBubbleView`, when `isAllLeft`.
 *
 * @param check The tick of the selection mode, if any.
 * @param avatar The avatar of the first message of a group; none under it.
 * @param slot The toolbar slot, placed by the slot itself.
 * @param hasQuote A reply: its line stands above the header, so the avatar
 * goes down by the height of that line, to stay beside the header.
 */
export function FlatRow({
  check,
  avatar,
  slot,
  avatarSize,
  hasQuote,
  children
}: {
  check: ReactNode
  avatar: ReactNode
  slot: ReactNode
  avatarSize: number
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
        {slot}
      </Box>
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
 * The text of a flat row with its marks and its read tick right after it,
 * wrapping under it when the text fills the line; the text keeps its natural
 * width there. Without marks nor tick, its own block, so that the last line
 * below is no sibling of the text.
 *
 * Used by: `FlatColumn`.
 */
function FlatText({
  body,
  marks,
  after
}: {
  body: ReactNode
  marks: ReactNode
  after: ReactNode
}): ReactElement {
  if (!marks && !after) return <Box sx={{ minWidth: 0 }}>{body}</Box>
  return (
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
      {after ? (
        <Box
          component="span"
          sx={{
            display: 'inline-block',
            fontSize: messageText.fontSize,
            lineHeight: messageText.lineHeight,
            // An icon has no baseline of its own: `middle` puts it on the
            // middle of the x-height of the text, and the inline-block gives
            // the row the baseline of the text line.
            '& > *': { verticalAlign: 'middle' }
          }}
        >
          {after}
        </Box>
      ) : null}
    </Box>
  )
}

/**
 * The last line of a flat row, aligned left: the status when the message has
 * no text, the footer and the seen avatars. Nothing when all are empty.
 *
 * Used by: `FlatColumn`.
 */
function FlatLastLine({
  status,
  footer,
  seen
}: {
  status: ReactNode
  footer: ReactNode
  seen: ReactNode
}): ReactElement | null {
  if (!status && !footer && !seen) return null
  return (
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
  )
}

/**
 * What a flat row holds in its one column: the quote of a reply (its recall
 * line, above everything), the header (name and time) of the first message of
 * a group, the text with the marks and the status (read ticks of an own
 * message) right after it, then the children, reactions, thread, and one last
 * line: the footer and the seen avatars, aligned left (only when there is one).
 * A message with no text (`hasText` false: an attachment alone) has nothing to
 * put the status after, so the status goes on that last line instead, under
 * the attachment.
 *
 * How it works: plain children of `FlatRow`'s column. Under the first message
 * the time is in the header, right after the name; the following ones
 * have no time at all (Figma, 2026-12-09).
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
  hasText,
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
  hasText: boolean
  avatarSize: number
  children: ReactNode
}): ReactElement {
  // The status follows the text, or the attachment when there is no text
  const afterText = hasText ? status : null
  const lastLine = hasText ? null : status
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
          // baseline: the name and the time share one text line (designer, 2026-12-10)
          sx={{ display: 'flex', alignItems: 'baseline', gap: 1, minWidth: 0 }}
        >
          {authorName}
          {/* Right after the name; a block box, so that the auto margin of the
            time has no room to push it to the edge */}
          <Box sx={{ flexShrink: 0 }}>{meta}</Box>
        </Box>
      ) : null}
      <ShieldMark label={shieldLabel} />
      <ForwardedMark label={forwardedLabel} />
      <FlatText body={body} marks={marks} after={afterText} />
      {children}
      {reactions ? <Box sx={{ mt: 0.5 }}>{reactions}</Box> : null}
      {thread ? <Box sx={{ mt: 1 }}>{thread}</Box> : null}
      <FlatLastLine status={lastLine} footer={footer} seen={seen} />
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
