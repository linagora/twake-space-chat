// Local design system: the avatar of the assistant of the user, its outlined
// icon in the primary colour on a light gradient of it. Candidate for
// twake-ui.
import { type ReactElement } from 'react'

import { Assistant, Icon } from '@linagora/twake-icons'
import { Avatar, useTheme } from '@linagora/twake-mui'

export function AssistantAvatar({ size }: { size: number }): ReactElement {
  const theme = useTheme()
  const palette = theme.vars.palette
  const main = palette.primary.main
  return (
    <Avatar
      size={size}
      alt=""
      sx={{
        // The gradient of the avatar IA of the Figma library
        background: `linear-gradient(137deg, ${theme.alpha(main, 0.06)} 7%, ${palette.action.hover} 96%)`,
        color: 'primary.main'
      }}
    >
      <Icon icon={Assistant} size={Math.round(size * 0.6)} color={main} />
    </Avatar>
  )
}
