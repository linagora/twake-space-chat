// Local design system: the two small parts of the share link of the info panel,
// its address on one line and the note of a room the link alone does not open
// (D864, D749).
import type { ReactElement } from 'react'

import { Icon, Lock } from '@linagora/twake-icons'
import { Typography } from '@linagora/twake-mui'

/**
 * An address on one line cut by an ellipsis, the whole of it kept as text
 * and as title. Used by: InfoPanel (share link, public link).
 */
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

/**
 * The note of a room the link alone does not open (D749): a lock, then a
 * few words. On MUI 9 `color="text.secondary"` sets no colour, hence `sx`.
 * Used by: InfoPanel.
 */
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
