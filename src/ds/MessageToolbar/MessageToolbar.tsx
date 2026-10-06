// Local design system: the actions of a message, floating over its top
// corner (quick reactions, reply, edit, delete), as in Slack. One tab stop:
// the arrows move between its buttons (WAI-ARIA toolbar pattern). Candidate
// for twake-ui.
import {
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode
} from 'react'

import { Paper } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

export interface MessageToolbarAction {
  label: string
  /** An icon, or an emoji for a quick reaction. */
  icon: ReactNode
  /** `anchor`: the button, to open a menu beside it. */
  onClick: (anchor: HTMLElement) => void
  'data-testid'?: string
}

export const KEY_STEPS: Record<
  string,
  (index: number, count: number) => number
> = {
  ArrowRight: (index, count) => (index + 1) % count,
  ArrowLeft: (index, count) => (index + count - 1) % count,
  Home: () => 0,
  End: (_index, count) => count - 1
}

export function MessageToolbar({
  label,
  actions
}: {
  /** Names the group for screen readers: « Message actions ». */
  label: string
  actions: readonly MessageToolbarAction[]
}): ReactElement {
  const [active, setActive] = useState(0)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const current = Math.min(active, actions.length - 1)

  const move = (event: KeyboardEvent): void => {
    const step = KEY_STEPS[event.key]
    if (!step) return
    event.preventDefault()
    // The arrows of the toolbar are not those of the timeline
    event.stopPropagation()
    const next = step(current, actions.length)
    setActive(next)
    buttons.current[next]?.focus()
  }

  return (
    <Paper
      role="toolbar"
      aria-label={label}
      elevation={2}
      onKeyDown={move}
      sx={{ display: 'flex', gap: 0.25, p: 0.25, borderRadius: 2 }}
    >
      {actions.map((action, index) => (
        <IconAction
          key={action.label}
          ref={(element: HTMLButtonElement | null) => {
            buttons.current[index] = element
          }}
          size="small"
          tabIndex={index === current ? 0 : -1}
          label={action.label}
          data-testid={action['data-testid']}
          onFocus={() => {
            setActive(index)
          }}
          onClick={event => {
            action.onClick(event.currentTarget)
          }}
          sx={{ width: 32, height: 32, fontSize: 18 }}
        >
          {action.icon}
        </IconAction>
      ))}
    </Paper>
  )
}
