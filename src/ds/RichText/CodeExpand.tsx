import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type ReactElement
} from 'react'

import { Check, Copy, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { ExpandWindow } from './ExpandWindow'
import { IconAction } from '../IconAction/IconAction'
import { LiveStatus } from '../LiveStatus/LiveStatus'
import { OpenInFull } from '../icons'

const COPIED_MS = 2000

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

function useCopied(onRefused?: () => void): {
  isCopied: boolean
  copy: (text: string, view: Window) => Promise<void>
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
    copy: async (text, view) => {
      try {
        await view.navigator.clipboard.writeText(text)
      } catch {
        onRefused?.()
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

function isSelectAll(event: KeyboardEvent): boolean {
  return event.key.toLowerCase() === 'a' && (event.metaKey || event.ctrlKey)
}

export function CodeExpandDialog({
  code,
  title,
  closeLabel,
  copyLabel,
  copiedLabel,
  onClose,
  onCopyRefused
}: {
  code: string
  title: string
  closeLabel: string
  copyLabel: string
  copiedLabel: string
  onClose: () => void
  onCopyRefused?: () => void
}): ReactElement {
  const pre = useRef<HTMLPreElement>(null)
  const { isCopied, copy } = useCopied(onCopyRefused)
  return (
    <ExpandWindow
      title={title}
      closeLabel={closeLabel}
      testIdPrefix="code-expand"
      onClose={onClose}
      onKeyDown={event => {
        if (!isSelectAll(event) || !pre.current) return
        event.preventDefault()
        pre.current.ownerDocument.getSelection()?.selectAllChildren(pre.current)
      }}
      actions={
        <IconAction
          label={isCopied ? copiedLabel : copyLabel}
          data-testid="code-expand-copy"
          onClick={() => {
            void copy(code, pre.current?.ownerDocument.defaultView ?? window)
          }}
        >
          <Icon icon={isCopied ? Check : Copy} size={20} />
        </IconAction>
      }
    >
      <Box
        component="pre"
        ref={pre}
        tabIndex={0}
        sx={theme => ({
          flex: 1,
          m: 0,
          p: 2,
          overflow: 'auto',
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
    </ExpandWindow>
  )
}
