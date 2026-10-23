// Local design system: the tick of a row that is picked in a list, drawn
// only (the row carries the checkbox role): round, or a square box before
// the row, empty until picked (Flutter « Add people »).
// Candidate for twake-ui.
import { type ReactElement } from 'react'

import { Check, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { Arriving } from '../Arriving/Arriving'
import { useHasChanged } from '../motion'

export function CheckCircle({
  isChecked,
  isSquare = false
}: {
  isChecked: boolean
  isSquare?: boolean
}): ReactElement {
  // The tick of a press grows in; one drawn ticked with its list does not
  const isPressed = useHasChanged(isChecked)
  const tick = <Icon icon={Check} size={14} />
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
      {isChecked && isPressed ? (
        <Arriving isInline from="scale(0.6)" ms={125} data-testid="tick">
          {tick}
        </Arriving>
      ) : null}
      {isChecked && !isPressed ? tick : null}
    </Box>
  )
}
