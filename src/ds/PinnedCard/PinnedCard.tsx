// Local design system: one pinned message as a card of the pinned pane
// (option A, 2026-11-28). Candidate for twake-ui.
import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  useId,
  useLayoutEffect,
  useRef,
  useState
} from 'react'

import { Icon, Next, Pin } from '@linagora/twake-icons'
import { Box, Button, Typography } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'
import { Stack } from '../Stack/Stack'
import { CAN_HOVER } from '../hover'
import { rem } from '../rem'
import { clampLines, messageText, tabularNums } from '../text'

/** The lines a card shows before « Read all ». */
const FOLDED_LINES = 3

/**
 * A pinned message as a card, a list item: avatar, author, when it was
 * sent and its number (as in the banner « 1/5 ») on top, then the body,
 * folded to 3 lines with « Read all » / « Show less » only when it is longer,
 * then « Unpin » and « Go to message », icons named by a tooltip. The body
 * takes the text styles of the bubble (`messageText`). A click anywhere on
 * the card goes to the message, as « Go to message » (Clément, 2026-11-29).
 *
 * How it works: the body is clamped with CSS `line-clamp`; `useFolded`
 * measures whether a line is cut, so « Read all » shows only then. The card
 * is no button, so that no control sits inside another (axe
 * nested-interactive): a click on it calls `onOpen` unless it lands on a
 * control inside (Unpin, « Read all », a link of the body), which keeps its
 * own action; the keyboard reaches the message by « Go to message ».
 *
 * Used by: ui/PinnedView.
 */
export function PinnedCard({
  avatar,
  author,
  authorClassName,
  sentAt,
  position,
  children,
  labels,
  onOpen,
  onUnpin
}: {
  avatar: ReactNode
  author: string
  /** The capital of the author's name (D209), from `capitalisedName`. */
  authorClassName?: string
  /** The date and time, already formatted. */
  sentAt: string
  /** 1 for the first of the banner. */
  position: number
  /** The body: the formatted text, or the name of a file. */
  children: ReactNode
  labels: { readAll: string; showLess: string; open: string; unpin: string }
  onOpen: () => void
  /** Absent: the user may not change the pins, no « Unpin ». */
  onUnpin?: () => void
}): ReactElement {
  const { body, isExpanded, isCut, toggle } = useFolded()
  // « Read all » names the body it opens (aria-controls)
  const bodyId = useId()

  return (
    <Box
      component="li"
      data-testid="pinned-view-item"
      onClick={event => {
        if (!isOnControl(event.target)) onOpen()
      }}
      sx={{
        border: 1,
        borderColor: 'divider',
        borderRadius: 3,
        backgroundColor: 'background.paper',
        p: 1.5,
        cursor: 'pointer',
        [CAN_HOVER]: { '&:hover': { backgroundColor: 'action.hover' } }
      }}
    >
      <Stack direction="row" gap={1.5} align="center">
        {avatar}
        <Stack grow>
          {/* The caption of twake-mui is the bubble author's label */}
          <Typography
            variant="caption"
            color="primary"
            className={authorClassName}
            dir="auto"
            sx={{ overflowWrap: 'anywhere' }}
          >
            {author}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {sentAt}
          </Typography>
        </Stack>
        <Typography variant="caption" color="text.secondary" sx={tabularNums}>
          {String(position)}
        </Typography>
      </Stack>
      <Box
        ref={body}
        id={bodyId}
        dir="auto"
        sx={{
          mt: 1,
          // As the bubble: body2 of twake-mui is weight 500 (ui-auditor)
          typography: 'body1',
          ...messageText,
          // A word with no break (an id, a long link) wraps at the card
          overflowWrap: 'anywhere',
          ...(isExpanded
            ? {}
            : {
                ...clampLines(FOLDED_LINES),
                // line-clamp counts no line of a table (285 px high in
                // Chromium, for 60): its height is cut instead
                '&:has([data-table-scroll])': {
                  maxHeight: rem(20 * FOLDED_LINES)
                }
              })
        }}
      >
        {children}
      </Box>
      <Stack direction="row" gap={1} align="center">
        {isCut ? (
          <Button
            size="small"
            data-testid="pinned-view-read-all"
            aria-expanded={isExpanded}
            aria-controls={bodyId}
            onClick={toggle}
          >
            {isExpanded ? labels.showLess : labels.readAll}
          </Button>
        ) : null}
        <Stack grow />
        {/* Icons named by their tooltip: a written label wrapped in the
            360 px pane (ui-auditor, 2026-11-28) */}
        {onUnpin ? (
          <IconAction
            label={labels.unpin}
            size="small"
            data-testid="pinned-view-unpin"
            onClick={onUnpin}
          >
            <Icon icon={Pin} size={18} />
          </IconAction>
        ) : null}
        <IconAction
          label={labels.open}
          size="small"
          data-testid="pinned-view-open"
          onClick={onOpen}
        >
          <Icon icon={Next} size={18} />
        </IconAction>
      </Stack>
    </Box>
  )
}

/** A click on a control of the card (a button, a link), not on the card. */
function isOnControl(target: EventTarget): boolean {
  return (
    target instanceof Element &&
    target.closest('button, a, [role="button"], [role="link"]') !== null
  )
}

/**
 * Whether a clamped body cuts a line, and its « Read all » toggle: a layout
 * effect compares `scrollHeight` with `clientHeight` while folded, again
 * when a ResizeObserver sees its size change. Opened, it is not measured:
 * « Show less » stays. Used by: PinnedCard.
 */
function useFolded(): {
  body: RefObject<HTMLDivElement | null>
  isExpanded: boolean
  isCut: boolean
  toggle: () => void
} {
  const body = useRef<HTMLDivElement>(null)
  const [isExpanded, setIsExpanded] = useState(false)
  const [isCut, setIsCut] = useState(false)
  useLayoutEffect(() => {
    const node = body.current
    if (isExpanded || !node) return undefined
    const measure = (): void => {
      setIsCut(node.scrollHeight > node.clientHeight)
    }
    measure()
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(node)
    return () => {
      observer?.disconnect()
    }
  }, [isExpanded])
  return {
    body,
    isExpanded,
    isCut,
    toggle: () => {
      setIsExpanded(!isExpanded)
    }
  }
}
