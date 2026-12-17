import type { ReactElement } from 'react'

import { Icon, Lock } from '@linagora/twake-icons'
import { Typography } from '@linagora/twake-mui'

export function LinkLine({
  testId,
  address
}: {
  testId: string
  address: string
}): ReactElement {
  return (
    <Typography variant="body2" noWrap data-testid={testId} title={address}>
      {address}
    </Typography>
  )
}

export function InviteOnlyNote({ label }: { label: string }): ReactElement {
  return (
    <Typography
      variant="caption"
      component="p"
      data-testid="share-link-invite-only"
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
        color: 'text.secondary'
      }}
    >
      <Icon icon={Lock} size={14} aria-hidden />
      {label}
    </Typography>
  )
}
