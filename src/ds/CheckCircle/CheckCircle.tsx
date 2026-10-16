// Local design system: the tick of a row that is picked in a list, drawn
// only (the row carries the checkbox role): round before the row, or a
// filled square at its end, shown only once picked (Figma « Add people »).
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Check, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

export function CheckCircle({
  isChecked,
  isSquare = false
}: {
  isChecked: boolean
  isSquare?: boolean
}): ReactElement | null {
  if (isSquare && !isChecked) return null
  return (
    <Box
      component="span"
      aria-hidden
      sx={{
        flexShrink: 0,
        width: 20,
        height: 20,
        mr: isSquare ? 0 : 1.5,
        borderRadius: isSquare ? '4px' : '50%',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: 2,
        borderColor: isChecked ? 'primary.main' : 'text.secondary',
        color: 'primary.contrastText',
        backgroundColor: isChecked ? 'primary.main' : undefined
      }}
    >
      {isChecked ? <Icon icon={Check} size={14} /> : null}
    </Box>
  )
}
