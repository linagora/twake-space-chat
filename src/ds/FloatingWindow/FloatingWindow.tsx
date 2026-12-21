import {
  type KeyboardEventHandler,
  type ReactElement,
  type ReactNode,
  useEffect,
  useRef,
  type RefObject
} from 'react'

import { Box, useTheme } from '@linagora/twake-mui'

import {
  THREAD_WINDOW_BOTTOM_OFFSET,
  THREAD_WINDOW_FOLDED_WIDTH,
  THREAD_WINDOW_WIDTH
} from '../ChatShell/layout'
import { FIELD_MAX_VAR } from '../Composer/fieldMax'
import { PhoneSizedArea } from '../Composer/rowButton'
import { arriving, EASE_DRAWER } from '../motion'
import { updateFloatingWindowsGaps } from './FloatingWindowsGap'

const CLEARANCE = '--composer-clearance'
const WINDOW_HEIGHT = `min(640px, calc(100dvh - 180px - var(${CLEARANCE}, ${String(THREAD_WINDOW_BOTTOM_OFFSET)}px)))`

function pageComposer(stack: HTMLElement | null): Element | null {
  const composers = document.querySelectorAll('[data-testid="composer"]')
  return Array.from(composers).find(each => !stack?.contains(each)) ?? null
}

function useComposerClearance(node: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    let composer: Element | null = null
    let gapsShown = false
    const resizes =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    function update(): void {
      const next = pageComposer(node.current)
      if (next !== composer) {
        if (composer) resizes?.unobserve(composer)
        if (next) resizes?.observe(next)
        composer = next
      }
      const top = composer?.getBoundingClientRect().top
      if (top === undefined) node.current?.style.removeProperty(CLEARANCE)
      else
        node.current?.style.setProperty(
          CLEARANCE,
          `${String(Math.max(0, Math.round(window.innerHeight - top)) + 8)}px`
        )
      gapsShown = updateFloatingWindowsGaps(node.current, gapsShown, composer)
    }
    const changes = new MutationObserver(update)
    changes.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-minimized']
    })
    window.addEventListener('resize', update)
    const stack = node.current
    function onLanded(event: AnimationEvent): void {
      if (event.target instanceof Node && event.target.parentNode === stack)
        update()
    }
    stack?.addEventListener('animationend', onLanded)
    update()
    return () => {
      resizes?.disconnect()
      changes.disconnect()
      window.removeEventListener('resize', update)
      stack?.removeEventListener('animationend', onLanded)
      updateFloatingWindowsGaps(null, gapsShown)
    }
  }, [node])
}

export function FloatingWindowStack({
  children
}: {
  children: ReactNode
}): ReactElement {
  const theme = useTheme()
  const stack = useRef<HTMLDivElement>(null)
  useComposerClearance(stack)
  return (
    <Box
      ref={stack}
      sx={{
        position: 'fixed',
        right: 16,
        bottom: `var(${CLEARANCE}, ${String(THREAD_WINDOW_BOTTOM_OFFSET)}px)`,
        maxWidth: 'calc(100vw - 32px)',
        display: 'flex',
        flexDirection: 'row-reverse',
        alignItems: 'flex-end',
        gap: 1,
        zIndex: theme.zIndex.drawer,
        pointerEvents: 'none',
        '& > *': { pointerEvents: 'auto' },
        [theme.breakpoints.down('md')]: {
          left: 0,
          right: 0,
          maxWidth: 'none',
          flexDirection: 'column-reverse',
          alignItems: 'stretch',
          gap: 0
        }
      }}
    >
      {children}
    </Box>
  )
}

export function FloatingWindow({
  label,
  header,
  isMinimized,
  children,
  onKeyDown,
  'data-testid': testId,
  'data-thread-id': threadId
}: {
  label: string
  header: ReactNode
  isMinimized: boolean
  children: ReactNode
  onKeyDown?: KeyboardEventHandler<HTMLElement>
  'data-testid'?: string
  'data-thread-id'?: string
}): ReactElement {
  const theme = useTheme()
  const narrow = theme.breakpoints.down('md')
  return (
    <Box
      role="dialog"
      aria-modal={false}
      aria-label={label}
      data-testid={testId}
      data-thread-id={threadId}
      data-minimized={isMinimized}
      onKeyDown={onKeyDown}
      sx={{
        position: 'relative',
        minWidth: 0,
        flexShrink: 1,
        ...(isMinimized
          ? {
              width: THREAD_WINDOW_FOLDED_WIDTH,
              borderRadius: 3
            }
          : {
              width: THREAD_WINDOW_WIDTH,
              height: WINDOW_HEIGHT,
              [FIELD_MAX_VAR]: `min(60dvh, calc(${WINDOW_HEIGHT} - 280px))`,
              borderRadius: 3
            }),
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        boxShadow: 8,
        border: 1,
        borderColor: 'divider',
        backgroundColor: theme.vars.palette.background.paper,
        ...arriving('translateY(16px)', 200, EASE_DRAWER),
        [narrow]: isMinimized
          ? {
              width: 'auto',
              borderRadius: '12px 12px 0 0',
              borderBottom: 0
            }
          : {
              position: 'fixed',
              inset: 0,
              width: 'auto',
              maxWidth: 'none',
              height: 'auto',
              [FIELD_MAX_VAR]: '60dvh',
              borderRadius: 0,
              paddingTop: 'env(safe-area-inset-top, 0px)',
              paddingRight: 'env(safe-area-inset-right, 0px)',
              paddingLeft: 'env(safe-area-inset-left, 0px)'
            }
      }}
    >
      {header}
      <Box
        sx={{
          flex: 1,
          minHeight: 0,
          display: isMinimized ? 'none' : 'flex',
          flexDirection: 'column'
        }}
      >
        <PhoneSizedArea.Provider value>{children}</PhoneSizedArea.Provider>
      </Box>
    </Box>
  )
}
