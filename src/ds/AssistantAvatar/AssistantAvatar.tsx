// Local design system: the avatar of the assistant of the user, its icon
// white on the blue of the AI button (`Ai` of twake-icons). Candidate for
// twake-ui.
import { type ReactElement } from 'react'

import { Assistant, Icon } from '@linagora/twake-icons'
import { Avatar } from '@linagora/twake-mui'

export function AssistantAvatar({ size }: { size: number }): ReactElement {
  return (
    <Avatar
      size={size}
      alt=""
      sx={{
        background: 'linear-gradient(229deg, #57abff, #1d7aff)',
        // White for `currentColor` too: the icon only sets its fill
        color: '#fff'
      }}
    >
      <Icon icon={Assistant} size={Math.round(size * 0.6)} color="#fff" />
    </Avatar>
  )
}
