// Local design system: the app bar of Twake Chat, full width above the panes:
// the logo on the left; help, the Twake apps and the account on the right. A
// button without an action is shown disabled, never hidden. The banner
// landmark of the page, as the bar of the platform (`@linagora/twake-bar`,
// D64) is when it takes its place. twake-mui has no app bar of its own, nor
// an apps grid or a logo (docs/twake-mui-gaps.md): the logo is
// `public/twake-chat-logo.svg`.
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
  /** The feedback button (Dxxx), before Help; nothing when feedback is off. */
  feedback?: ReactNode
  labels: {
    help: string
    apps: string
    /** Why the apps button is disabled: no Twake platform for the account */
    appsUnavailable?: string
    account: string
  }
  onHelp?: (event: MouseEvent<HTMLElement>) => void
  onApps?: (event: MouseEvent<HTMLElement>) => void
  /** The picture of the user, in the account button. */
  avatar: ReactNode
  onAccount?: (event: MouseEvent<HTMLElement>) => void
  /** Whether the account menu is open. */
  isAccountOpen?: boolean
  /** A dot on the avatar: messages wait in another account (the label says so). */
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
  // CSS variables: the colours follow the light or dark scheme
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
        // Clear of the notch and of the status bar of a phone
        // (viewport-fit=cover, D634); 0 elsewhere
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
          {/* The logo of the Flutter Twake Chat (twake-on-matrix) */}
          <Box
            component="img"
            src="/twake-chat-logo.svg"
            alt="Twake Chat"
            // Its size before it loads (1193 × 221 at 28 px high): the bar
            // does not shift when it comes (Lighthouse, CLS)
            width={151}
            height={28}
            sx={theme => ({
              display: 'block',
              height: 28,
              // « Twake » is drawn in black: turned white on the dark scheme,
              // the purple of « Chat » kept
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
