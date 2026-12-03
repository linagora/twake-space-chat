// Local design system: the card that floats over the app with a yes/no
// question of the assistant (a shortcut to its room): avatar, a line of
// context, a bold title, the text, and the buttons. A region, not a status:
// it holds actions. Candidate for twake-ui.
import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type Ref
} from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Button, Typography } from '@linagora/twake-mui'

import { AssistantAvatar } from '../AssistantAvatar/AssistantAvatar'
import { IconAction } from '../IconAction/IconAction'
import { arriving, EASE_OUT } from '../motion'

export function AssistantQuestionCard({
  label,
  context,
  title,
  body,
  yesLabel,
  noLabel,
  openLabel,
  closeLabel,
  moreLabel,
  lessLabel,
  failureText,
  isDisabled,
  depth = 0,
  onAnswer,
  onOpen,
  onClose,
  onEscape,
  onClosedWithFocus,
  onToggleText
}: {
  /** Names the region for screen readers. */
  label: string
  context?: string
  title: string
  /** Absent when the text is hidden (a shared screen). */
  body?: string
  yesLabel: string
  noLabel: string
  openLabel: string
  closeLabel: string
  /** The toggle that shows the whole text, when the card cut it. */
  moreLabel: string
  lessLabel: string
  /** The answer did not go out: said under the buttons, which stay. */
  failureText?: string
  isDisabled: boolean
  /** 0 for the card on top; more for the ones behind it, inert (D193). */
  depth?: number
  /** Absent when the text is hidden: the card only opens the room. */
  onAnswer?: (answer: 'yes' | 'no') => void
  onOpen: () => void
  onClose: () => void
  /** Escape pressed with the focus in the front card. */
  onEscape?: () => void
  /** The card went while the focus was in it: the host moves it on. */
  onClosedWithFocus?: () => void
  /** « More » or « Less » pressed. */
  onToggleText?: (isExpanded: boolean) => void
}): ReactElement {
  const card = useRef<HTMLDivElement>(null)
  const titleRef = useRef<HTMLElement>(null)
  const bodyRef = useRef<HTMLElement>(null)
  // Drawn at the front: a new question. Drawn behind, it only moves up
  const [isNew] = useState(depth === 0)
  const [isExpanded, setIsExpanded] = useState(false)
  const [isCut, setIsCut] = useState(false)
  // Only while collapsed can the text be seen cut: once opened it stays open
  useLayoutEffect(() => {
    if (isExpanded) return undefined
    const measure = (): void => {
      setIsCut(
        [titleRef.current, bodyRef.current].some(
          node => node !== null && node.scrollHeight > node.clientHeight
        )
      )
    }
    measure()
    // The width, the font or the text can change what is cut
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    for (const node of [titleRef.current, bodyRef.current]) {
      if (node) observer?.observe(node)
    }
    // jsdom has no font set
    void (document as Partial<Document>).fonts?.ready.then(measure)
    return () => {
      observer?.disconnect()
    }
  }, [title, body, isExpanded])
  const clamp = (lines: number): object =>
    isExpanded
      ? {}
      : {
          display: '-webkit-box',
          WebkitLineClamp: lines,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden'
        }
  const closedWithFocus = useRef(onClosedWithFocus)
  closedWithFocus.current = onClosedWithFocus
  // Before the card leaves the page, the focus is still in it
  useLayoutEffect(
    () => () => {
      if (card.current?.contains(document.activeElement)) {
        closedWithFocus.current?.()
      }
    },
    []
  )
  return (
    <Box
      ref={card}
      role="region"
      aria-label={label}
      onKeyDown={event => {
        if (depth === 0 && event.key === 'Escape' && !event.defaultPrevented) {
          onEscape?.()
        }
      }}
      // A card behind the first is only seen: not read, not reached
      aria-hidden={depth > 0 ? true : undefined}
      inert={depth > 0}
      data-testid={
        depth > 0 ? 'assistant-question-card-behind' : 'assistant-question-card'
      }
      sx={{
        // All cards share one cell: the tallest sets the stack, the others
        // stretch to it and peek out below by their offset
        gridArea: '1 / 1',
        zIndex: 10 - depth,
        display: 'flex',
        gap: 1.5,
        p: 2,
        borderRadius: 2,
        bgcolor: theme => theme.vars.palette.background.paper,
        color: theme => theme.vars.palette.text.primary,
        boxShadow: 6,
        transformOrigin: 'bottom center',
        transform: `translateY(${String(depth * 8)}px) scale(${String(1 - depth * 0.04)})`,
        opacity: depth > 1 ? 0.85 : 1,
        pointerEvents: depth > 0 ? 'none' : 'auto',
        // A new question arrives from its edge; the cards behind move back
        // on the same curve, and one that comes forward does not arrive
        // again (D633)
        ...(isNew && arriving('translateY(-8px)', 200)),
        transition: `transform 200ms ${EASE_OUT}, opacity 200ms ${EASE_OUT}`,
        '@media (prefers-reduced-motion: reduce)': { transition: 'none' }
      }}
    >
      <AssistantAvatar size={32} />
      <Box
        sx={{
          minWidth: 0,
          flex: 1,
          // Never taller than a phone screen: the text scrolls inside
          overflowWrap: 'anywhere'
        }}
      >
        {/* Only the text scrolls: the buttons stay in sight */}
        <Box sx={{ maxHeight: 'calc(100dvh - 180px)', overflowY: 'auto' }}>
          {context ? (
            <Typography
              variant="caption"
              sx={{
                display: 'block',
                color: theme => theme.vars.palette.text.secondary
              }}
            >
              {context}
            </Typography>
          ) : null}
          <Typography
            ref={titleRef}
            variant="subtitle2"
            data-testid="question-title"
            sx={clamp(2)}
          >
            {title}
          </Typography>
          {body ? (
            <Typography
              ref={bodyRef}
              variant="body2"
              data-testid="question-body"
              sx={{ mt: 0.5, ...clamp(4) }}
            >
              {body}
            </Typography>
          ) : null}
        </Box>
        {isCut || isExpanded ? (
          <Button
            size="small"
            data-testid="question-card-toggle"
            onClick={() => {
              setIsExpanded(!isExpanded)
              onToggleText?.(!isExpanded)
            }}
          >
            {isExpanded ? lessLabel : moreLabel}
          </Button>
        ) : null}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1.5 }}>
          {(onAnswer ? (['yes', 'no'] as const) : []).map(answer => (
            <Button
              key={answer}
              variant="outlined"
              color="inherit"
              size="small"
              // Not `disabled`: the focus stays on the button just pressed
              aria-disabled={isDisabled}
              data-testid={`question-card-${answer}`}
              onClick={() => {
                if (!isDisabled) onAnswer?.(answer)
              }}
              sx={{
                '&[aria-disabled="true"]': {
                  opacity: theme => theme.palette.action.disabledOpacity
                }
              }}
            >
              {answer === 'yes' ? yesLabel : noLabel}
            </Button>
          ))}
          <Button
            size="small"
            data-testid="question-card-open"
            onClick={onOpen}
          >
            {openLabel}
          </Button>
        </Box>
        {failureText ? (
          <Typography variant="caption" color="error" role="alert">
            {failureText}
          </Typography>
        ) : null}
      </Box>
      <IconAction
        label={closeLabel}
        size="small"
        data-testid="question-card-close"
        onClick={onClose}
        sx={{ alignSelf: 'flex-start' }}
      >
        <Icon icon={Cross} />
      </IconAction>
    </Box>
  )
}

/**
 * The cards of the open questions, newest on top: floating over the app,
 * top right. `moreCount` hidden ones show as « +N ».
 */
export function AssistantQuestionStack({
  children,
  moreCount,
  moreLabel,
  ref
}: {
  children: ReactNode
  ref?: Ref<HTMLDivElement>
  moreCount: number
  moreLabel: string
}): ReactElement {
  return (
    <Box
      ref={ref}
      sx={{
        position: 'fixed',
        // Clear of the notch (D634; 0 elsewhere)
        top: 'calc(16px + env(safe-area-inset-top, 0px))',
        right: 'calc(16px + env(safe-area-inset-right, 0px))',
        // Under the dialogs, which cover it
        zIndex: theme => theme.zIndex.modal - 1,
        width: 'min(360px, calc(100vw - 32px))',
        display: 'flex',
        flexDirection: 'column'
      }}
    >
      <Box sx={{ display: 'grid' }}>{children}</Box>
      {moreCount > 0 ? (
        <Typography
          variant="caption"
          data-testid="question-more"
          sx={{
            alignSelf: 'center',
            mt: 2,
            px: 1,
            borderRadius: 1,
            bgcolor: theme => theme.vars.palette.background.paper,
            color: theme => theme.vars.palette.text.primary,
            boxShadow: 2
          }}
        >
          {moreLabel}
        </Typography>
      ) : null}
    </Box>
  )
}
