// Local design system: a section of a settings page, after the
// « Notifications » page of the Figma: a bold heading, its controls 8 px
// under it, a small muted helper under what it explains. Away from that
// Figma page (a deviation recorded in DECISION.md), a thin line parts the
// groups: every section that is not the first child of its container draws
// a 1 px line above itself, in the `divider` colour, with the same space on
// each side (16 px, 8 px in Compact). The space under the line is the
// padding of the section; the space above is the gap of the container, which
// must take it from `useSettingsGap`. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Box, Typography } from '@linagora/twake-mui'

import { useDense } from '@/ds/Density/Density'

/**
 * The space on each side of the line above a section, in theme units: 16 px,
 * 8 px in Compact.
 *
 * How it works: reads the density context (`useDense`). A section uses it as
 * the padding under its line; a container of sections must use it as its
 * `gap`, so that the space above the line is the same.
 *
 * Used by: SettingsSection, SettingsScreen, SecuritySettings, FolderPage.
 */
export function useSettingsGap(): number {
  return useDense() ? 1 : 2
}

/**
 * A group of a settings page: a bold heading with its controls; `id` names
 * the group (aria-labelledby).
 *
 * How it works: a column whose inner gap follows the density. The CSS
 * selector `* + &` matches the section only when something comes before it
 * in the same container: it then draws the line that parts the groups, a top
 * border on the section itself, and the first thing of a page gets none.
 *
 * Used by: the settings pages (Notifications, Appearance, Security, Folders,
 * the contacts visibility of Account) and FolderPage.
 */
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
  const space = useSettingsGap()
  return (
    <Box
      data-testid={testId}
      sx={theme => ({
        display: 'flex',
        flexDirection: 'column',
        gap: isDense ? 0.5 : 1,
        // Not the first child: `:not(:first-child)` without the warning
        // Emotion logs for that selector
        '* + &': {
          borderTop: `1px solid ${theme.vars.palette.divider}`,
          pt: space
        }
      })}
    >
      <Typography
        variant="subtitle1"
        component="h2"
        id={id}
        sx={{ fontWeight: 600 }}
      >
        {title}
      </Typography>
      {children}
    </Box>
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
