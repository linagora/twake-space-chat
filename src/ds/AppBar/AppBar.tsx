import { type MouseEvent, type ReactElement, type ReactNode } from 'react'

import { Apps, HelpOutlined, Icon } from '@linagora/twake-icons'
import {
  AppBar as MuiAppBar,
  Box,
  Toolbar,
  useTheme
} from '@linagora/twake-mui'

import { IconAction } from '@/ds/IconAction/IconAction'

export interface AppBarProps {
  feedback?: ReactNode
  labels: {
    help: string
    apps: string
    appsUnavailable?: string
    account: string
  }
  onHelp?: (event: MouseEvent<HTMLElement>) => void
  onApps?: (event: MouseEvent<HTMLElement>) => void
  avatar: ReactNode
  onAccount?: (event: MouseEvent<HTMLElement>) => void
  isAccountOpen?: boolean
  hasUnreadElsewhere?: boolean
}

export function AppBar({
  feedback,
  labels,
  onHelp,
  onApps,
  avatar,
  onAccount,
  isAccountOpen = false,
  hasUnreadElsewhere = false
}: AppBarProps): ReactElement {
  const palette = useTheme().vars.palette
  return (
    <MuiAppBar
      position="static"
      component="header"
      elevation={0}
      sx={{
        backgroundColor: palette.background.paper,
        color: palette.text.primary,
        borderBottom: 1,
        borderColor: palette.divider,
        paddingTop: 'env(safe-area-inset-top, 0px)',
        paddingLeft: 'env(safe-area-inset-left, 0px)',
        paddingRight: 'env(safe-area-inset-right, 0px)'
      }}
    >
      <Toolbar variant="dense" sx={{ gap: 1, minHeight: 56 }}>
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            flex: 1,
            minWidth: 0
          }}
        >
          <Box
            component="img"
            src="/twake-chat-logo.svg"
            alt="Twake Chat"
            width={151}
            height={28}
            sx={theme => ({
              display: 'block',
              height: 28,
              ...theme.applyStyles('dark', {
                filter: 'invert(1) hue-rotate(180deg)'
              })
            })}
          />
        </Box>
        {feedback}
        <IconAction
          label={labels.help}
          aria-haspopup="menu"
          disabled={!onHelp}
          onClick={onHelp}
          data-testid="app-bar-help"
        >
          <Icon icon={HelpOutlined} />
        </IconAction>
        <IconAction
          label={labels.apps}
          tooltip={onApps ? undefined : labels.appsUnavailable}
          disabled={!onApps}
          onClick={onApps}
          data-testid="app-bar-apps"
        >
          <Icon icon={Apps} />
        </IconAction>
        <IconAction
          label={labels.account}
          aria-haspopup="menu"
          aria-expanded={isAccountOpen}
          disabled={!onAccount}
          onClick={onAccount}
          data-testid="app-bar-account"
          sx={{ padding: 0.5 }}
        >
          {avatar}
          {hasUnreadElsewhere && (
            <Box
              data-testid="account-unread"
              aria-hidden
              sx={{
                position: 'absolute',
                top: 2,
                right: 2,
                width: 10,
                height: 10,
                borderRadius: '50%',
                backgroundColor: palette.primary.main,
                border: 2,
                borderColor: palette.background.paper
              }}
            />
          )}
        </IconAction>
      </Toolbar>
    </MuiAppBar>
  )
}
