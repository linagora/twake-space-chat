import { type ReactElement } from 'react'

import { Check, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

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
