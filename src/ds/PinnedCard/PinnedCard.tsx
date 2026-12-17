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

const FOLDED_LINES = 3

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
  authorClassName?: string
  sentAt: string
  position: number
  children: ReactNode
  labels: { readAll: string; showLess: string; open: string; unpin: string }
  onOpen: () => void
  onUnpin?: () => void
}): ReactElement {
  const { body, isExpanded, isCut, toggle } = useFolded()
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
          typography: 'body1',
          ...messageText,
          overflowWrap: 'anywhere',
          ...(isExpanded
            ? {}
            : {
                ...clampLines(FOLDED_LINES),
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

function isOnControl(target: EventTarget): boolean {
  return (
    target instanceof Element &&
    target.closest('button, a, [role="button"], [role="link"]') !== null
  )
}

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
