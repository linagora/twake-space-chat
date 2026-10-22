// Local design system: a section of a settings page, after the
// « Notifications » page of the Figma (sections 16 px apart, by the screen): a
// bold heading, its controls 8 px under it, a small muted helper under what
// it explains. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Typography } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'
import { Stack } from '@/ds/Stack/Stack'

/** A bold heading with its controls; `id` names a group (aria-labelledby). */
export function SettingsSection({
  title,
  id,
  children,
  'data-testid': testId
}: {
  title: string
  id?: string
  children: ReactNode
  'data-testid'?: string
}): ReactElement {
  const isDense = useDense()
  return (
    <Stack gap={isDense ? 0.5 : 1} data-testid={testId}>
      <Typography
        variant="subtitle1"
        component="h2"
        id={id}
        sx={{ fontWeight: 600 }}
      >
        {title}
      </Typography>
      {children}
    </Stack>
  )
}

/** The small muted line under a setting, closer to it than the next one. */
export function SettingHelper({
  children,
  ...rest
}: {
  children: ReactNode
  role?: 'status'
  'data-testid'?: string
}): ReactElement {
  return (
    <Typography variant="caption" color="text.secondary" {...rest}>
      {children}
    </Typography>
  )
}
