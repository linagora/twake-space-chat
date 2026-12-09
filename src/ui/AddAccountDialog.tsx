import { useMutation } from '@tanstack/react-query'
import { useId, useState, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  TextField,
  Typography
} from '@linagora/twake-mui'

import { MAX_ACCOUNTS, useSession, type LoginChoices } from '@/app/session'
import { Stack } from '@/ds/Stack/Stack'
import { isSubmitEnter } from '@/ds/imeEnter'

import { ClosableDialogTitle } from './ClosableDialogTitle'
import { accountErrorKey } from './accounts'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'

/**
 * Adds another Matrix account (D373): a server name or a user id, then the
 * ways its homeserver offers to sign in (its `/login`): the providers of its
 * SSO, in a popup, and a password form when it has one.
 */
export function AddAccountDialog({
  onClose,
  initialServer = ''
}: {
  onClose: () => void
  /** A server or user id to start from: an account signed out, added again. */
  initialServer?: string
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const session = useSession()
  const titleId = useId()
  const [server, setServer] = useState(initialServer)
  const [choices, setChoices] = useState<LoginChoices | null>(null)
  const [user, setUser] = useState('')
  const [password, setPassword] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const fail = (error: unknown): void => {
    setProblem(t(accountErrorKey(error), { max: MAX_ACCOUNTS }))
  }

  const discover = useMutation({
    mutationFn: () => session.discoverLogin(server),
    onMutate: () => {
      setProblem(null)
    },
    onSuccess: found => {
      setChoices(found)
      setUser(found.user ?? '')
    },
    onError: fail
  })
  const add = useMutation({
    mutationFn: async (
      way: { idpId: string | null } | { user: string; password: string }
    ) => {
      if (!choices) return
      if ('idpId' in way) {
        await session.addAccountWithSso(choices, way.idpId)
      } else {
        await session.addAccountWithPassword(choices, way.user, way.password)
      }
      app.tracking.trackUiAction({
        name: 'account_added',
        method: 'idpId' in way ? 'sso' : 'password',
        input: 'pointer'
      })
    },
    onMutate: () => {
      setProblem(null)
    },
    onSuccess: onClose,
    onError: fail
  })
  // A popup of the SSO the user closed never answers: its buttons stay
  // usable, a click opens it again
  const isBusy =
    discover.isPending || (add.isPending && 'password' in add.variables)
  const signInWithPassword = (): void => {
    if (user.trim() !== '' && password !== '') {
      add.mutate({ user: user.trim(), password })
    }
  }

  return (
    <Dialog
      open
      size="small"
      aria-labelledby={titleId}
      onClose={onClose}
      data-testid="add-account-dialog"
    >
      <ClosableDialogTitle id={titleId} onClose={onClose}>
        {t('accounts.dialogTitle')}
      </ClosableDialogTitle>
      <DialogContent>
        {choices === null ? (
          <TextField
            fullWidth
            margin="normal"
            label={t('accounts.server')}
            helperText={t('accounts.serverHelp')}
            value={server}
            // A server name is no sentence: no capital, no correction, the
            // keyboard of addresses
            slotProps={{
              htmlInput: {
                'data-testid': 'add-account-server',
                autoCapitalize: 'none',
                autoCorrect: 'off',
                spellCheck: false,
                inputMode: 'url'
              }
            }}
            onChange={event => {
              setServer(event.target.value)
            }}
            onKeyDown={event => {
              if (isSubmitEnter(event) && server.trim() !== '') {
                discover.mutate()
              }
            }}
          />
        ) : (
          <Stack gap={2}>
            <Typography variant="body2" data-testid="add-account-server-name">
              {/* The well-known may point elsewhere: where the password goes */}
              {new URL(choices.homeserverUrl).host === choices.serverName
                ? t('accounts.on', { server: choices.serverName })
                : t('accounts.onVia', {
                    server: choices.serverName,
                    host: new URL(choices.homeserverUrl).host
                  })}
            </Typography>
            {choices.sso ? (
              <Stack gap={1}>
                {/* Each button opens the popup from its click */}
                {choices.sso.identityProviders.length > 0 ? (
                  choices.sso.identityProviders.map(provider => (
                    <Button
                      key={provider.id}
                      variant="outlined"
                      disabled={isBusy}
                      data-testid="add-account-idp"
                      onClick={() => {
                        add.mutate({ idpId: provider.id })
                      }}
                    >
                      {t('accounts.signInWith', { name: provider.name })}
                    </Button>
                  ))
                ) : (
                  <Button
                    variant="outlined"
                    disabled={isBusy}
                    data-testid="add-account-sso"
                    onClick={() => {
                      add.mutate({ idpId: null })
                    }}
                  >
                    {t('accounts.signInSso')}
                  </Button>
                )}
                <Typography variant="caption" color="text.secondary">
                  {t('accounts.sameIdp')}
                </Typography>
              </Stack>
            ) : null}
            {choices.sso && choices.hasPassword ? (
              <Typography variant="body2" color="text.secondary">
                {t('accounts.or')}
              </Typography>
            ) : null}
            {choices.hasPassword ? (
              <Stack gap={1}>
                <TextField
                  fullWidth
                  label={t('accounts.user')}
                  autoComplete="username"
                  value={user}
                  slotProps={{
                    htmlInput: {
                      'data-testid': 'add-account-user',
                      autoCapitalize: 'none',
                      autoCorrect: 'off',
                      spellCheck: false
                    }
                  }}
                  onChange={event => {
                    setUser(event.target.value)
                  }}
                />
                <TextField
                  fullWidth
                  type="password"
                  label={t('accounts.password')}
                  autoComplete="current-password"
                  value={password}
                  slotProps={{
                    htmlInput: { 'data-testid': 'add-account-password' }
                  }}
                  onChange={event => {
                    setPassword(event.target.value)
                  }}
                  onKeyDown={event => {
                    if (isSubmitEnter(event)) signInWithPassword()
                  }}
                />
              </Stack>
            ) : null}
          </Stack>
        )}
        {problem ? (
          <Typography
            variant="body2"
            color="error"
            role="alert"
            data-testid="add-account-error"
          >
            {problem}
          </Typography>
        ) : null}
      </DialogContent>
      <DialogActions>
        {choices === null ? (
          <Button
            variant="contained"
            data-testid="add-account-continue"
            disabled={isBusy || server.trim() === ''}
            onClick={() => {
              discover.mutate()
            }}
          >
            {t('accounts.continue')}
          </Button>
        ) : (
          <>
            <Button
              disabled={isBusy}
              data-testid="add-account-back"
              onClick={() => {
                setChoices(null)
                setProblem(null)
              }}
            >
              {t('common.back')}
            </Button>
            {choices.hasPassword ? (
              <Button
                variant="contained"
                data-testid="add-account-sign-in"
                disabled={isBusy || user.trim() === '' || password === ''}
                onClick={signInWithPassword}
              >
                {t('accounts.signIn')}
              </Button>
            ) : null}
          </>
        )}
      </DialogActions>
    </Dialog>
  )
}
