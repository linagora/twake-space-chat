// Local design system: the actions of a message, floating over its top
// corner (quick reactions, reply, edit, delete), as in Slack. Candidate for
// twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { IconButton, Paper } from '@linagora/twake-mui'

export interface MessageToolbarAction {
  label: string
  /** An icon, or an emoji for a quick reaction. */
  icon: ReactNode
  /** `anchor`: the button, to open a menu beside it. */
  onClick: (anchor: HTMLElement) => void
  'data-testid'?: string
}

export function MessageToolbar({
  label,
  actions
}: {
  /** Names the group for screen readers: « Message actions ». */
  label: string
  actions: readonly MessageToolbarAction[]
}): ReactElement {
  return (
    <Paper
      role="toolbar"
      aria-label={label}
      elevation={2}
      sx={{ display: 'flex', gap: 0.25, p: 0.25, borderRadius: 2 }}
    >
      {actions.map(action => (
        <IconButton
          key={action.label}
          size="small"
          aria-label={action.label}
          title={action.label}
          data-testid={action['data-testid']}
          onClick={event => {
            action.onClick(event.currentTarget)
          }}
          sx={{ width: 32, height: 32, fontSize: 18 }}
        >
          {action.icon}
        </IconButton>
      ))}
    </Paper>
  )
}
