// Local design system: a white card of the info panel holding sections
// (title above content), separated by lines, as in the mockups. Candidate for
// twake-ui.
import { Fragment, type ReactElement, type ReactNode } from 'react'

import { Box, Divider, Typography, useTheme } from '@linagora/twake-mui'

export interface PanelSection {
  title: string
  content: ReactNode
  /** A control beside the content (copy button). */
  action?: ReactNode
}

export function PanelCard({
  sections
}: {
  sections: PanelSection[]
}): ReactElement | null {
  const theme = useTheme()
  // CSS variables: the colours follow the light or dark scheme
  const palette = theme.vars.palette
  if (sections.length === 0) return null
  return (
    <Box
      sx={{
        mx: 2,
        px: 2,
        borderRadius: 2,
        backgroundColor: palette.background.paper
      }}
    >
      {sections.map((section, index) => (
        <Fragment key={section.title}>
          {index > 0 ? <Divider /> : null}
          <Box sx={{ py: 1.75 }}>
            <Typography variant="body2" color="text.secondary" component="h3">
              {section.title}
            </Typography>
            <Box
              sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5 }}
            >
              <Box
                sx={{
                  flex: 1,
                  minWidth: 0,
                  typography: 'body2',
                  overflowWrap: 'anywhere',
                  whiteSpace: 'pre-wrap'
                }}
              >
                {section.content}
              </Box>
              {section.action}
            </Box>
          </Box>
        </Fragment>
      ))}
    </Box>
  )
}
