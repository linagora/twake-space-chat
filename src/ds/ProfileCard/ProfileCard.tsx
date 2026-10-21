// Local design system: the cards of the profile page (Figma Profile): a thin
// grey outline, soft corners, no shadow, rows with a line between them.
import { type ReactElement } from 'react'

import { Check, Icon, Right } from '@linagora/twake-icons'
import {
  Box,
  FormControlLabel,
  ListItemButton,
  ListItemText,
  Radio,
  Typography,
  type BoxProps
} from '@linagora/twake-mui'

export function ProfileCard(props: BoxProps): ReactElement {
  return (
    <Box
      {...props}
      sx={{
        border: 1,
        borderColor: 'divider',
        borderRadius: '16px',
        overflow: 'hidden',
        '& > * + *': { borderTop: 1, borderColor: 'divider' }
      }}
    />
  )
}

/** A row that opens something: label, optional value, chevron. */
export function ProfileRow({
  label,
  value,
  onClick,
  'data-testid': testId
}: {
  label: string
  value?: string | null
  onClick: () => void
  'data-testid'?: string
}): ReactElement {
  return (
    <ListItemButton
      data-testid={testId}
      onClick={onClick}
      sx={{ minHeight: 56, px: 2, gap: 2 }}
    >
      <ListItemText primary={label} />
      {value ? (
        <Typography color="text.secondary" noWrap>
          {value}
        </Typography>
      ) : null}
      <Icon icon={Right} color="action" />
    </ListItemButton>
  )
}

/** A choice of a radio group; the chosen one ends with a blue check. */
export function ProfileChoice({
  value,
  label,
  inputTestId
}: {
  value: string
  label: string
  inputTestId: string
}): ReactElement {
  return (
    <FormControlLabel
      value={value}
      label={label}
      labelPlacement="start"
      sx={{ m: 0, minHeight: 56, pl: 2, justifyContent: 'space-between' }}
      control={
        <Radio
          disableRipple
          icon={<Box sx={{ width: 24, height: 24 }} />}
          checkedIcon={<Icon icon={Check} color="primary" />}
          slotProps={{ input: { 'data-testid': inputTestId } as object }}
        />
      }
    />
  )
}
