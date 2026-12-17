import { type ReactElement } from 'react'

import { Button, type ButtonProps } from '@linagora/twake-mui'

import { Stack } from '../Stack/Stack'

const PAIR = { minWidth: { xs: 0, sm: 160 }, flex: { xs: 1, sm: 'none' } }

export function PillButton({
  cancel,
  ...props
}: ButtonProps & {
  cancel?: ButtonProps & { 'data-testid'?: string }
}): ReactElement {
  return (
    <Stack padding={2} direction="row" gap={1} justify="end">
      {cancel ? <Button variant="outlined" {...cancel} sx={PAIR} /> : null}
      <Button
        variant="contained"
        {...props}
        sx={cancel ? PAIR : { minWidth: 160 }}
      />
    </Stack>
  )
}
