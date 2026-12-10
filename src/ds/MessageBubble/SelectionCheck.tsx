// Local design system: the tick of a message in selection mode.
import { type ReactElement } from 'react'

import { Check, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

/**
 * The round tick drawn before a message while the user selects messages.
 *
 * How it works: a plain `span`, hidden from assistive tech (the row itself is
 * the checkbox, `role="checkbox"` with `aria-checked`). It sits at the
 * middle of a bubble and at the top of a flat row.
 *
 * Used by: `MessageBubbleView`.
 *
 * @param selection The selection state of the row; none draws nothing.
 * @param isFlat A flat row of « All on the left ».
 */
export function SelectionCheck({
  selection,
  isFlat
}: {
  selection: { isChecked: boolean } | undefined
  isFlat: boolean
}): ReactElement | null {
  if (!selection) return null
  return (
    <Box
      component="span"
      aria-hidden
      data-testid="message-check"
      sx={{
        alignSelf: isFlat ? 'flex-start' : 'center',
        flexShrink: 0,
        width: 20,
        height: 20,
        borderRadius: '50%',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        border: 2,
        borderColor: selection.isChecked ? 'primary.main' : 'text.secondary',
        color: 'primary.contrastText',
        backgroundColor: selection.isChecked ? 'primary.main' : undefined
      }}
    >
      {selection.isChecked ? <Icon icon={Check} size={14} /> : null}
    </Box>
  )
}
