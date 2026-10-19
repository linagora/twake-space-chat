// Local design system: the « banner » of Library Twake (node 435:274), a
// full-width bar under a header on the grey of the theme (#1d212a at 5 %):
// its action (an icon and a text button) centred, a close « x » at the right.
// Candidate for twake-ui (it has no Banner).
import { type ReactElement, type ReactNode } from 'react'

import { CrossSmall, Icon } from '@linagora/twake-icons'
import { Box } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'

export function Banner({
  children,
  closeLabel,
  onClose,
  ...props
}: {
  /** What the banner says or offers, centred. */
  children: ReactNode
  /** The name of the close button. */
  closeLabel: string
  onClose: () => void
  'data-testid'?: string
}): ReactElement {
  return (
    <Box
      sx={{
        position: 'relative',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        minHeight: 48,
        px: 5,
        // The neutral grey of the theme, light and dark
        bgcolor: 'action.hover'
      }}
      {...props}
    >
      {children}
      {/* Over the bar, so the content stays centred on the whole width */}
      <Box
        sx={{
          position: 'absolute',
          insetInlineEnd: 8,
          display: 'flex'
        }}
      >
        <IconAction size="small" label={closeLabel} onClick={onClose}>
          <Icon icon={CrossSmall} />
        </IconAction>
      </Box>
    </Box>
  )
}
