// Local design system: a code block of a message opened in a window that
// fills the screen but stays a window, from a button that shows only while
// the pointer is over the block (as in Slack). The window wraps the long
// lines, Cmd+A (Ctrl+A) selects its code alone, and a button copies it.
// Candidate for twake-ui.
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement
} from 'react'

import { Check, Copy, Cross, Icon } from '@linagora/twake-icons'
import { Box, Dialog, Typography } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'
import { LiveStatus } from '../LiveStatus/LiveStatus'
import { OpenInFull } from '../icons'

const COPIED_MS = 2000

/**
 * The block of code the pointer is over, if any: set on mouse over, cleared
 * on leave and on any scroll (its place on screen is then stale). Over the
 * expand button itself (`data-expand-code`) the block is kept.
 */
export function useCodeExpandPre(): {
  pre: HTMLPreElement | null
  onMouseOver: (event: MouseEvent) => void
  onMouseLeave: () => void
} {
  const [pre, setPre] = useState<HTMLPreElement | null>(null)
  useEffect(() => {
    if (!pre) return undefined
    const clear = (): void => {
      setPre(null)
    }
    document.addEventListener('scroll', clear, {
      capture: true,
      passive: true
    })
    return () => {
      document.removeEventListener('scroll', clear, { capture: true })
    }
  }, [pre])
  return {
    pre,
    onMouseOver: event => {
      const target = event.target as Element
      if (target.closest('[data-expand-code]')) return
      setPre(target.closest('pre'))
    },
    onMouseLeave: () => {
      setPre(null)
    }
  }
}

/**
 * The expand button over the top right of a hovered code block, placed
 * against `host` (its positioned ancestor). `onOpen` gets the text of the
 * block: the button is outside it, so `textContent` is the code alone.
 */
export function CodeExpandButton({
  pre,
  host,
  label,
  onOpen
}: {
  pre: HTMLPreElement
  host: HTMLElement
  label: string
  onOpen: (code: string) => void
}): ReactElement {
  const block = pre.getBoundingClientRect()
  const frame = host.getBoundingClientRect()
  return (
    <Box
      data-expand-code
      sx={{
        position: 'absolute',
        top: block.top - frame.top + 4,
        right: frame.right - block.right + 4,
        zIndex: 1
      }}
    >
      <IconAction
        size="small"
        label={label}
        data-testid="code-expand"
        onClick={() => {
          onOpen(pre.textContent)
        }}
        sx={theme => ({
          border: 1,
          borderColor: 'divider',
          backgroundColor: theme.vars.palette.background.paper
        })}
      >
        <Icon icon={OpenInFull} size={16} />
      </IconAction>
    </Box>
  )
}

/**
 * Copies a text to the clipboard; `isCopied` is true for 2 s after the
 * browser took it, and stays false when it refuses. A copy of `useCopy` of
 * `src/ui`, which the design system may not import; the timer is cleared
 * on unmount (the cleanup of the Effect).
 */
function useCopied(): {
  isCopied: boolean
  copy: (text: string) => Promise<void>
} {
  const [isCopied, setIsCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(
    () => () => {
      clearTimeout(timer.current)
    },
    []
  )
  return {
    isCopied,
    copy: async text => {
      try {
        await navigator.clipboard.writeText(text)
      } catch {
        // Refused (no https, no permission): the button keeps its name
        return
      }
      setIsCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => {
        setIsCopied(false)
      }, COPIED_MS)
    }
  }
}

/** Cmd+A or Ctrl+A: the shortcut that selects all. */
function isSelectAll(event: KeyboardEvent): boolean {
  return event.key === 'a' && (event.metaKey || event.ctrlKey)
}

/**
 * The windowed full screen of a code block: as wide and tall as the screen
 * keeps it a window (full screen on a phone), the code in a scroll area
 * that wraps the long lines and that the keyboard can reach (tabIndex 0).
 * Cmd+A (Ctrl+A), wherever the focus is in the window, selects the code
 * alone, not the page behind it: the key handler is on the Dialog. The Copy
 * button of the header puts the code on the clipboard and says « copied »
 * for 2 s, also to a screen reader (`LiveStatus`).
 *
 * Used by: RichText (the messages of MessageItem and ImageAlbum).
 */
export function CodeExpandDialog({
  code,
  title,
  closeLabel,
  copyLabel,
  copiedLabel,
  onClose
}: {
  code: string
  title: string
  closeLabel: string
  copyLabel: string
  copiedLabel: string
  onClose: () => void
}): ReactElement {
  const titleId = useId()
  const pre = useRef<HTMLPreElement>(null)
  const { isCopied, copy } = useCopied()
  return (
    <Dialog
      open
      size="full"
      onClose={onClose}
      onKeyDown={(event: KeyboardEvent) => {
        if (!isSelectAll(event) || !pre.current) return
        event.preventDefault()
        window.getSelection()?.selectAllChildren(pre.current)
      }}
      aria-labelledby={titleId}
      data-testid="code-expand-dialog"
      slotProps={{
        paper: {
          sx: { display: 'flex', flexDirection: 'column', height: '100%' }
        }
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          p: 1,
          pl: 2,
          borderBottom: 1,
          borderColor: 'divider'
        }}
      >
        <Typography id={titleId} variant="subtitle1" sx={{ flex: 1 }}>
          {title}
        </Typography>
        <IconAction
          label={isCopied ? copiedLabel : copyLabel}
          data-testid="code-expand-copy"
          onClick={() => {
            void copy(code)
          }}
        >
          <Icon icon={isCopied ? Check : Copy} size={20} />
        </IconAction>
        <IconAction
          label={closeLabel}
          data-testid="code-expand-close"
          onClick={onClose}
        >
          <Icon icon={Cross} size={20} />
        </IconAction>
      </Box>
      <Box
        component="pre"
        ref={pre}
        tabIndex={0}
        sx={theme => ({
          flex: 1,
          m: 0,
          p: 2,
          overflow: 'auto',
          // No sideways scroll: a long line wraps, even with no space in it
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere',
          tabSize: 4,
          fontFamily:
            'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
          fontSize: '0.875rem',
          lineHeight: 1.5,
          color: theme.vars.palette.text.primary
        })}
      >
        {code}
      </Box>
      <LiveStatus text={isCopied ? copiedLabel : ''} />
    </Dialog>
  )
}
