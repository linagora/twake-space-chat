import { type ReactElement, type ReactNode, useRef } from 'react'

import { Box } from '@linagora/twake-mui'

import { messageText } from '../text'
import { AuthorButton } from './AuthorButton'
import { FlatReplyQuote, quoteOffset } from './FlatReplyQuote'
import { ForwardedMark, ShieldMark } from './ForwardedMark'
import { type Quote } from './ReplyQuote'
import { ENDS_WITH_LIST, lastItemSx } from './listEndSx'
import { useStatusAfterLastWord } from './useStatusAfterLastWord'

export const ROW_PADDING_PX = 16
const AVATAR_GAP_PX = 16
export const FLAT_CONTENT_MAX_PX = 900

export function flatContentEdge(avatarSize: number): number {
  return ROW_PADDING_PX + avatarSize + AVATAR_GAP_PX
}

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

const STATUS_ROOM = '24px'
const OWN = ':not([data-table-scroll])'
const TEXT_BOX = `div${OWN}:not(:has(div${OWN}))`

const reserveSx = {
  content: '""',
  display: 'inline-block',
  width: STATUS_ROOM
}

function FlatText({
  body,
  marks,
  after
}: {
  body: ReactNode
  marks: ReactNode
  after: ReactNode
}): ReactElement {
  const boxRef = useRef<HTMLDivElement>(null)
  const statusRef = useRef<HTMLDivElement>(null)
  useStatusAfterLastWord(boxRef, statusRef, !marks && !!after, body)
  if (!marks && !after) return <Box sx={{ minWidth: 0 }}>{body}</Box>
  return (
    <Box
      ref={boxRef}
      sx={{
        position: 'relative',
        width: 'fit-content',
        maxWidth: '100%',
        minWidth: 0,
        ...(marks
          ? {
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'baseline',
              columnGap: 1,
              '& > [dir]': { flex: '0 1 auto' },
              '& > :not([dir], [data-flat-status])': {
                pr: after ? STATUS_ROOM : 0
              }
            }
          : {
              [`& > [dir]:not(:has(div${OWN})):not(${ENDS_WITH_LIST})::after`]:
                reserveSx,
              [`& > [dir] ${TEXT_BOX}:not(${ENDS_WITH_LIST})::after`]:
                reserveSx,
              ...lastItemSx('', reserveSx),
              ...lastItemSx(TEXT_BOX, reserveSx),
              [`& > [dir] ${TEXT_BOX}:has(> p:last-child)::after`]: {
                display: 'none'
              },
              [`& > [dir] ${TEXT_BOX} > p:last-child::after`]: reserveSx
            })
      }}
    >
      {body}
      {marks}
      {after ? (
        <Box
          ref={statusRef}
          data-flat-status
          sx={{
            position: 'absolute',
            right: 0,
            bottom: 0,
            fontSize: messageText.fontSize,
            lineHeight: messageText.lineHeight,
            '& > *': { verticalAlign: 'middle' }
          }}
        >
          {after}
        </Box>
      ) : null}
    </Box>
  )
}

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
          sx={{ display: 'flex', alignItems: 'baseline', gap: 1, minWidth: 0 }}
        >
          {authorName}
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
    '&:has([data-table-scroll])': { maxWidth: 'calc(100% + 24px)' }
  }
}
