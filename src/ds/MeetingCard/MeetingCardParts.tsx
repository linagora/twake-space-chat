// Local design system: the parts of `MeetingCard`, the date tile and its
// links, apart so that the card reads as its layout.
import { type ReactElement } from 'react'

import { Icon, type IconProps } from '@linagora/twake-icons'
import { Box, Link } from '@linagora/twake-mui'

/** The tile of the mockup: a small calendar page. */
const TILE = 48

/**
 * A link of the card, opened in a new tab: a link, not a text button, so
 * no padding; 24 px high, the target of WCAG 2.2; in the orange of
 * Calendar. The event in Calendar, centred under the actions, and a video
 * link nobody vouches for, with its icon. Used by: MeetingCard.
 */
export function CardLink({
  href,
  icon,
  isCentred = false,
  children,
  'data-testid': testId
}: {
  href: string
  icon?: IconProps['icon']
  isCentred?: boolean
  children: string
  'data-testid'?: string
}): ReactElement {
  return (
    <Link
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      data-testid={testId}
      variant="body3"
      underline="hover"
      sx={theme => ({
        display: 'inline-flex',
        alignItems: 'center',
        alignSelf: isCentred ? 'center' : undefined,
        gap: 1,
        minHeight: 24,
        minWidth: 0,
        maxWidth: '100%',
        overflowWrap: 'anywhere',
        fontWeight: 500,
        color: theme.vars.palette.warning.dark,
        // The dark orange is too dark on the dark scheme: its light one
        ...theme.applyStyles('dark', {
          color: theme.vars.palette.warning.light
        })
      })}
    >
      {icon ? <Icon icon={icon} /> : null}
      {children}
    </Link>
  )
}

/**
 * The small calendar page on the band: the month in the orange of
 * Calendar, upper case, the day under it. Used by: MeetingCard.
 */
export function DateTile({
  month,
  day
}: {
  month: string
  day: string
}): ReactElement {
  return (
    <Box
      sx={theme => ({
        flexShrink: 0,
        width: TILE,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        pt: 0.75,
        pb: 0.875,
        borderRadius: 1.25,
        border: `1px solid ${theme.vars.palette.divider}`,
        backgroundColor: theme.vars.palette.background.paper
      })}
    >
      <Box
        component="span"
        sx={theme => ({
          color: theme.vars.palette.warning.dark,
          ...theme.applyStyles('dark', {
            color: theme.vars.palette.warning.main
          }),
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: '0.08em',
          textTransform: 'uppercase'
        })}
      >
        {month}
      </Box>
      <Box
        component="span"
        sx={{ fontSize: 22, fontWeight: 600, lineHeight: 1.1 }}
      >
        {day}
      </Box>
    </Box>
  )
}
