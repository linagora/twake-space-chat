// Local design system: « + Add subspace » at the end of a group of a list,
// in the colour of a link, as the Twake Space sidebar shows it. Candidate
// for twake-ui.
import { type ReactElement } from 'react'

import { Plus, Icon } from '@linagora/twake-icons'
import { Box, Button } from '@linagora/twake-mui'

export function ListAddButton({
  label,
  accessibleLabel,
  depth = 0,
  isDense = false,
  onClick,
  'data-testid': testId
}: {
  label: string
  /** Names what it adds to, for screen readers; starts with `label`. */
  accessibleLabel?: string
  /** The level of the rows it adds to: indented as they are. */
  depth?: number
  /** The reduced view of the list: a shorter line. */
  isDense?: boolean
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      component="li"
      sx={{ listStyle: 'none', ml: 1 + depth * 3, py: isDense ? 0 : 0.25 }}
    >
      {/* A link-like action, not a call to action: text and icon, no fill */}
      <Button
        variant="text"
        size="small"
        startIcon={<Icon icon={Plus} size={12} />}
        aria-label={accessibleLabel}
        data-testid={testId}
        onClick={onClick}
        sx={{
          minHeight: 0,
          px: 1,
          py: isDense ? 0.25 : 0.5,
          borderRadius: '12px',
          // Smaller than the names of the rooms: an action, not a room
          fontSize: 13,
          lineHeight: '20px',
          fontWeight: 500,
          textTransform: 'none',
          '& .MuiButton-startIcon': { mr: 0.75, ml: 0 }
        }}
      >
        {label}
      </Button>
    </Box>
  )
}
