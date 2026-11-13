// Local design system: the header of a dialog of the Figma mockups (« New
// poll »): a round avatar holding its icon, a title with a line under it,
// the close button at the end. Candidate for twake-ui.
import { type ReactElement, type ReactNode } from 'react'

import { Cross, Icon } from '@linagora/twake-icons'
import { Box, Typography } from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

export function DialogHeader({
  icon,
  title,
  titleId,
  subtitle,
  closeLabel,
  onClose
}: {
  icon: ReactNode
  title: string
  /** The id the dialog names itself by (`aria-labelledby`). */
  titleId: string
  subtitle: string
  closeLabel: string
  onClose: () => void
}): ReactElement {
  return (
    <Box
      sx={{
        display: 'flex',
        alignItems: 'center',
        gap: 1,
        px: 3,
        py: 1
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: 32,
          height: 32,
          flexShrink: 0,
          borderRadius: '50%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          // The avatar of the mockup, white on its teal, as `AssistantAvatar`
          color: '#fff',
          background: 'linear-gradient(135deg, #81ead4 15%, #62c6b7 96%)'
        }}
      >
        {icon}
      </Box>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <Typography
          id={titleId}
          component="h2"
          variant="subtitle2"
          sx={{ fontWeight: 500 }}
        >
          {title}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {subtitle}
        </Typography>
      </Box>
      <IconAction
        label={closeLabel}
        data-testid="dialog-close"
        onClick={onClose}
      >
        <Icon icon={Cross} />
      </IconAction>
    </Box>
  )
}
