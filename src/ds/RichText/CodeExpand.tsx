// Local design system: a code block of a message opened in a window that
// fills the screen but stays a window, from a button that shows only while
// the pointer is over the block (as in Slack). Candidate for twake-ui.
import {
  useEffect,
  useId,
  useState,
  type MouseEvent,
  type ReactElement
} from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Dialog, Typography } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'
import { OpenInFull } from '../icons'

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
 * The windowed full screen of a code block: as wide and tall as the screen
 * keeps it a window (full screen on a phone), the code in a scroll area.
 */
export function CodeExpandDialog({
  code,
  title,
  closeLabel,
  onClose
}: {
  code: string
  title: string
  closeLabel: string
  onClose: () => void
}): ReactElement {
  const titleId = useId()
  return (
    <Dialog
      open
      size="full"
      onClose={onClose}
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
          label={closeLabel}
          data-testid="code-expand-close"
          onClick={onClose}
        >
          <Icon icon={Cross} size={20} />
        </IconAction>
      </Box>
      <Box
        component="pre"
        sx={theme => ({
          flex: 1,
          m: 0,
          p: 2,
          overflow: 'auto',
          whiteSpace: 'pre',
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
    </Dialog>
  )
}
