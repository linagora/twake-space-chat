import {
  useId,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode
} from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Dialog, Typography } from '@linagora/twake-mui'

import { IconAction } from '../IconAction/IconAction'

export function ExpandWindow({
  title,
  closeLabel,
  testIdPrefix,
  actions,
  onKeyDown,
  onClose,
  children
}: {
  title: string
  closeLabel: string
  testIdPrefix: string
  actions?: ReactNode
  onKeyDown?: (event: KeyboardEvent) => void
  onClose: () => void
  children: ReactNode
}): ReactElement {
  const titleId = useId()
  return (
    <Dialog
      open
      size="full"
      onClose={onClose}
      {...(onKeyDown && { onKeyDown })}
      aria-labelledby={titleId}
      data-testid={`${testIdPrefix}-dialog`}
      slotProps={{
        paper: {
          sx: { display: 'flex', flexDirection: 'column', height: '100%' }
        }
      }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 1,
          p: 1,
          pl: 2,
          borderBottom: 1,
          borderColor: 'divider'
        }}
      >
        <Typography id={titleId} variant="subtitle1" sx={{ flex: 1 }}>
          {title}
        </Typography>
        {actions}
        <IconAction
          label={closeLabel}
          data-testid={`${testIdPrefix}-close`}
          onClick={onClose}
        >
          <Icon icon={Cross} size={20} />
        </IconAction>
      </Box>
      {children}
    </Dialog>
  )
}
