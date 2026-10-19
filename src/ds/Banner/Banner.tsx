// Local design system: the « banner » of Library Twake, a full-width light
// blue bar under a header: its action (an icon and a text button) centred,
// a close « x » at the right. Candidate for twake-ui (it has no Banner).
import { type ReactElement, type ReactNode } from 'react'

import { CrossSmall, Icon } from '@linagora/twake-icons'
import { Alert } from '@linagora/twake-mui'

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
    <Alert
      severity="info"
      square
      icon={false}
      action={
        <IconAction size="small" label={closeLabel} onClick={onClose}>
          <Icon icon={CrossSmall} />
        </IconAction>
      }
      sx={{
        position: 'relative',
        justifyContent: 'center',
        alignItems: 'center',
        py: 0,
        '& .MuiAlert-message': { p: 0 },
        // Over the bar, so the content stays centred on the whole width
        '& .MuiAlert-action': {
          position: 'absolute',
          insetInlineEnd: 8,
          m: 0,
          p: 0
        }
      }}
      {...props}
    >
      {children}
    </Alert>
  )
}
