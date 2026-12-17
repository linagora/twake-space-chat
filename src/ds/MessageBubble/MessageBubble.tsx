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

const settling = keyframes({ from: { opacity: 1 }, to: { opacity: 0 } })

const tinted = (color: string): object => ({
  backgroundColor: color,
  '--message-tint': color
})

const EXPANDED = '[data-message-toolbar] [aria-expanded="true"]'
const findMore = (bubble: HTMLElement): HTMLElement | undefined =>
  Array.from(bubble.querySelectorAll<HTMLElement>(TILE_MORE)).at(-1) ??
  bubble.querySelector<HTMLElement>(
    '[data-message-toolbar] [aria-haspopup="menu"]'
  ) ??
  undefined

const HOVER = '[data-message-hover]:hover'

export interface MessageBubbleProps {
  isOwn: boolean
  isAllLeft?: boolean
  jumboEmoji?: boolean
  isBubbleless?: boolean
  author: string
  label?: string
  avatar?: ReactNode
  content: ReactNode
  time: string
  status?: ReactNode
  anchorId?: string
  isHighlighted?: boolean
  isMenuOpen?: boolean
  onAuthorClick?: () => void
  authorLabel?: string
  botLabel?: string | null
  authorMark?: ReactNode
  isFirstOfGroup?: boolean
  isLastOfGroup?: boolean
  isHideAuthor?: boolean
  quote?: Quote | null
  forwardedLabel?: string | null
  shieldLabel?: string | null
  editedLabel?: string | null
  beforeTime?: ReactNode
  toolbar?: ReactNode
  idleToolbar?: ReactNode
  seen?: ReactNode
  reactions?: ReactNode
  isPinned?: boolean
  pinnedLabel?: string
  footer?: ReactNode
  children?: ReactNode
  hasText?: boolean
  thread?: ReactNode
  isOneLine?: boolean
  isDense?: boolean
  selection?: { isChecked: boolean; onToggle: (isRange: boolean) => void }
  'data-testid'?: string
}

export const AVATAR_SIZE = 32
const TOOLBAR_SIZE = 32
export const AVATAR_GAP = 4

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
  const menuAtPointer = useMenuAtPointer(root => {
    lazy.ensure()
    return findMore(root)
  })
  const palette = theme.vars.palette
  const onRight = isOwn && !isAllLeft
  const isFlat = isAllLeft
  const showsAuthor = !onRight && isFirstOfGroup && !isHideAuthor
  const avatarNode = avatar ?? <NameAvatar size={AVATAR_SIZE} name={author} />
  const showsAvatar = !onRight && isLastOfGroup
  const bubbleColor = isOwn
    ? `color-mix(in srgb, ${palette.primary.main} 12%, ${palette.background.paper})`
    : palette.background.paper
  const hasChildren = Children.toArray(children).length > 0
  const isShort = useShort()
  const isBeside = isOneLine && (!isShort || (!reactions && !hasChildren))
  const hasBottomRow = hasChildren && !isBeside
  const hasNoBubble = !!jumboEmoji || isBubbleless
  const underQuote = bubbleUnderQuote(theme, !!quote, hasNoBubble)
  const swap = seenSwap(!!seen && toolbar !== undefined)
  const timeReactions = thread ? undefined : reactions
  const meta = (
    <MessageMeta
      isPinned={isPinned}
      pinnedLabel={pinnedLabel}
      editedLabel={editedLabel}
      beforeTime={beforeTime}
      time={time}
      status={isFlat ? null : status}
      isSecondary={isFlat}
    />
  )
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
        '& blockquote blockquote blockquote blockquote': {
          pl: 0,
          borderLeft: 0
        },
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
        '& a': {
          color: 'primary.dark',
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
      data-message
      role={selection ? 'checkbox' : 'article'}
      aria-checked={selection?.isChecked}
      aria-label={label ?? `${author}, ${time}`}
      tabIndex={-1}
      ref={lazy.rowRef}
      data-selected={selection?.isChecked ? true : undefined}
      onClickCapture={
        selection
          ? event => {
              event.preventDefault()
              event.stopPropagation()
              selection.onToggle(event.shiftKey)
            }
          : undefined
      }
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
        '&:focus-visible': {
          outline: 'none',
          ...(!selection?.isChecked &&
            tinted(theme.alpha(palette.text.primary, 0.06)))
        },
        ...(isMenuOpen && tinted(theme.alpha(palette.text.primary, 0.08))),
        ...(isHighlighted && {
          ...tinted(theme.alpha(palette.warning.main, 0.12)),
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
        pt: isFirstOfGroup ? (isDense ? 1 : 2) : isDense ? 0.25 : 0.5,
        ...rowLayoutSx(isFlat, isDense, isFirstOfGroup),
        ...skipOffScreen(64, '48px'),
        '& [data-message-toolbar]': { opacity: 0 },
        '& [data-message-toolbar] > *': { pointerEvents: 'none' },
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
        ...(!isFlat && {
          [CANNOT_HOVER]: {
            '&:has([data-table-scroll]) [data-message-toolbar]': {
              position: 'absolute',
              bottom: 36,
              [onRight ? 'left' : 'right']: 0
            }
          }
        }),
        [CAN_HOVER]: {
          ...swap.hover,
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
        inert={selection ? true : undefined}
        sx={{
          display: 'flex',
          gap: 1,
          flexDirection: onRight ? 'row-reverse' : 'row',
          minWidth: 0,
          px: 1.5,
          py: 0.5,
          mx: -1.5,
          my: -0.5,
          ...hoverLayoutSx(
            isFlat,
            `calc(min(75%, 520px) + ${String(AVATAR_SIZE + TOOLBAR_SIZE * 3 + 40)}px)`
          ),
          borderRadius: '16px',
          position: 'relative',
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
                  indent={onRight ? 0 : AVATAR_SIZE + AVATAR_GAP}
                  isFlat={hasNoBubble}
                />
              ) : null}
              <Box
                sx={{
                  display: 'flex',
                  gap: `${String(AVATAR_GAP)}px`,
                  alignItems: 'flex-end',
                  flexDirection: onRight ? 'row-reverse' : 'row',
                  maxWidth: '100%',
                  minWidth: 0,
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
                    px: 2,
                    pt: isDense ? 0.75 : 1,
                    pb: isDense ? 0.75 : 1,
                    borderRadius: `${String(BUBBLE_RADIUS)}px`,
                    '--bubble-color': bubbleColor,
                    backgroundColor: hasNoBubble ? 'transparent' : bubbleColor,
                    boxShadow: hasNoBubble
                      ? 'none'
                      : '0 1px 1px rgba(0, 0, 0, 0.1)',
                    ...underQuote,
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
                  {isLastOfGroup && !hasNoBubble ? (
                    <BubbleTail color={bubbleColor} onRight={onRight} />
                  ) : null}
                  {showsAuthor ? authorName : null}
                  <ShieldMark label={shieldLabel} />
                  <ForwardedMark label={forwardedLabel} />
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
                    ml: onRight ? 0 : `${String(AVATAR_SIZE + AVATAR_GAP)}px`,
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

const IN_FLOW = { slot: {}, toolbar: {} }

const FLOATING = {
  slot: { ml: 0, position: 'absolute', bottom: '100%', right: 0, zIndex: 1 },
  toolbar: {
    backgroundColor: 'background.paper',
    borderRadius: '20px',
    boxShadow: 2
  }
}

const SEEN = '[data-message-seen]'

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
  floating?: { slot: object; toolbar: object }
  reactionsRef?: RefObject<HTMLElement | null>
}): ReactElement | null {
  if (toolbar === undefined && !seen) return null
  return (
    <Box
      sx={{
        flexShrink: 0,
        position: 'relative',
        [onRight ? 'mr' : 'ml']: `${String(8 - AVATAR_GAP)}px`,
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
        alignItems: 'flex-start',
        columnGap: 1,
        flexGrow: 1
      }}
    >
      <Box
        sx={{
          ml: '-4px',
          mb: `calc(${theme.spacing(isDense ? 0.75 : 1)} * -1 - 12px)`,
          position: 'relative',
          zIndex: 1,
          minWidth: 0
        }}
      >
        {reactions}
      </Box>
      {meta}
    </Box>
  )
}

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
