import { useQuery } from '@tanstack/react-query'
import { useState, type ReactElement, type ReactNode } from 'react'

import { Icon, Logout, Plus } from '@linagora/twake-icons'
import { Button, ListItemIcon, MenuItem, Typography } from '@linagora/twake-mui'

import { type ReadyAccount, useSession } from '@/app/session'
import { Stack } from '@/ds/Stack/Stack'

import { AddAccountDialog } from './AddAccountDialog'
import { PersonAvatar } from './PersonAvatar'
import { useAccounts, useAccountsUnread } from './accounts'
import { ChatAppProvider, useChatApp } from './chatAppContext'
import { ownProfileQuery } from './queries'
import { useI18n } from './useI18n'

/** Renders `children` with the app of another account, for its own media and profile. */
function InAccount({
  account,
  children
}: {
  account: ReadyAccount
  children: ReactNode
}): ReactElement {
  const current = useChatApp()
  return (
    <ChatAppProvider
      value={{
        ...current,
        app: account.app,
        accountKey: account.accountKey,
        userId: account.userId,
        homeserverUrl: account.homeserverUrl,
        platform: account.platform,
        isSupervised: account.isSupervised === true
      }}
    >
      {children}
    </ChatAppProvider>
  )
}

/** The name and picture of an account, read by its own app, and what waits in it. */
function AccountIdentity({
  size,
  unread = 0
}: {
  size: number
  unread?: number
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey, userId, isSupervised } = useChatApp()
  const profile = useQuery(ownProfileQuery(app, accountKey)).data
  const name = profile?.name ?? userId
  return (
    <Stack direction="row" gap={1.5} align="center">
      <PersonAvatar
        name={name}
        mxcUrl={profile?.avatarUrl ?? null}
        size={size}
      />
      <Stack>
        <Typography variant="body2" noWrap>
          {name}
        </Typography>
        <Typography variant="caption" color="text.secondary" noWrap>
          {userId}
        </Typography>
        {isSupervised ? (
          <Typography variant="caption" color="text.secondary">
            {t('accounts.supervised')}
          </Typography>
        ) : null}
        {unread > 0 ? (
          <Typography
            variant="caption"
            color="error"
            data-testid="account-unread"
          >
            {t('rooms.unread', { smart_count: unread })}
          </Typography>
        ) : null}
      </Stack>
    </Stack>
  )
}

/** Puts another account on screen, and tells it to the analytics. */
function useSwitchAccount(): (userId: string) => void {
  const { app } = useChatApp()
  const { switchAccount } = useSession()
  return userId => {
    app.tracking.trackUiAction({ name: 'account_switched', input: 'pointer' })
    switchAccount(userId)
  }
}

/**
 * The accounts in the account menu of the app bar (D373): each with what
 * waits in it; a click puts it on screen. « Add an account » after them:
 * the menu closes, and `onAdd` opens the dialog.
 */
export function AccountMenuItems({
  onClose,
  onAdd
}: {
  onClose: () => void
  onAdd: () => void
}): ReactElement {
  const { t } = useI18n()
  const { accounts, activeUserId } = useAccounts()
  const unread = useAccountsUnread()
  const switchTo = useSwitchAccount()
  return (
    <>
      {accounts.length > 1
        ? accounts.map(account => {
            const count = unread.get(account.userId)?.unreadCount ?? 0
            const isActive = account.userId === activeUserId
            return (
              <MenuItem
                key={account.userId}
                selected={isActive}
                data-testid="account-switch"
                data-user-id={account.userId}
                onClick={() => {
                  onClose()
                  if (!isActive) switchTo(account.userId)
                }}
              >
                <InAccount account={account}>
                  <AccountIdentity size={28} unread={isActive ? 0 : count} />
                </InAccount>
              </MenuItem>
            )
          })
        : null}
      <MenuItem
        data-testid="add-account"
        onClick={() => {
          onClose()
          onAdd()
        }}
      >
        <ListItemIcon>
          <Icon icon={Plus} />
        </ListItemIcon>
        {t('accounts.add')}
      </MenuItem>
    </>
  )
}

/** « Sign out of all accounts », once there are several. */
export function SignOutAllItem({
  onClose
}: {
  onClose: () => void
}): ReactElement | null {
  const { t } = useI18n()
  const { app } = useChatApp()
  const { accounts } = useAccounts()
  const { signOutAll } = useSession()
  if (accounts.length < 2) return null
  return (
    <MenuItem
      data-testid="account-sign-out-all"
      onClick={() => {
        onClose()
        app.tracking.trackUiAction({
          name: 'account_signed_out',
          scope: 'all',
          input: 'pointer'
        })
        void signOutAll()
      }}
    >
      <ListItemIcon>
        <Icon icon={Logout} />
      </ListItemIcon>
      {t('accounts.signOutAll')}
    </MenuItem>
  )
}

/**
 * The Accounts section of the settings (D373): every account of the
 * browser, the one on screen marked; open another, add one, sign out. With
 * the bar of the Twake platform, which has its own menu, the way to them.
 */
export function AccountsSettings(): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const { accounts, activeUserId } = useAccounts()
  const unread = useAccountsUnread()
  const { signOut, signOutAll } = useSession()
  const switchTo = useSwitchAccount()
  const [isAdding, setIsAdding] = useState(false)
  return (
    <Stack gap={2} data-testid="accounts-settings">
      <Stack component="ul" gap={1.5}>
        {accounts.map(account => {
          const isActive = account.userId === activeUserId
          const count = unread.get(account.userId)?.unreadCount ?? 0
          return (
            <Stack
              component="li"
              key={account.userId}
              direction="row"
              align="center"
              gap={2}
              data-testid="accounts-row"
              data-user-id={account.userId}
            >
              <Stack grow>
                <InAccount account={account}>
                  <AccountIdentity size={36} />
                </InAccount>
              </Stack>
              {count > 0 && !isActive ? (
                <Typography variant="caption" color="text.secondary">
                  {t('rooms.unread', { smart_count: count })}
                </Typography>
              ) : null}
              {isActive ? (
                <Typography variant="caption" color="text.secondary">
                  {t('accounts.onScreen')}
                </Typography>
              ) : (
                <Button
                  size="small"
                  data-testid="accounts-open"
                  onClick={() => {
                    switchTo(account.userId)
                  }}
                >
                  {t('accounts.switch')}
                </Button>
              )}
            </Stack>
          )
        })}
      </Stack>
      <Stack direction="row" gap={1} wrap>
        <Button
          variant="outlined"
          data-testid="accounts-add"
          startIcon={<Icon icon={Plus} />}
          onClick={() => {
            setIsAdding(true)
          }}
        >
          {t('accounts.add')}
        </Button>
        <Button
          color="error"
          data-testid="accounts-sign-out"
          onClick={() => {
            app.tracking.trackUiAction({
              name: 'account_signed_out',
              scope: 'this',
              input: 'pointer'
            })
            void signOut()
          }}
        >
          {t('accounts.signOutThis')}
        </Button>
        {accounts.length > 1 ? (
          <Button
            color="error"
            data-testid="accounts-sign-out-all"
            onClick={() => {
              app.tracking.trackUiAction({
                name: 'account_signed_out',
                scope: 'all',
                input: 'pointer'
              })
              void signOutAll()
            }}
          >
            {t('accounts.signOutAll')}
          </Button>
        ) : null}
      </Stack>
      {isAdding ? (
        <AddAccountDialog
          onClose={() => {
            setIsAdding(false)
          }}
        />
      ) : null}
    </Stack>
  )
}
