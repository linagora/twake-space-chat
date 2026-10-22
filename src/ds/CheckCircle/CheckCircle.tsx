// Local design system: the tick of a row that is picked in a list, drawn
// only (the row carries the checkbox role): round, or a square box before
// the row, empty until picked (Flutter « Add people »).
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
}): ReactElement {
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
