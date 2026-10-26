import { useMutation } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { Icon, Key } from '@linagora/twake-icons'
import { Alert, Button, Typography } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { describeError } from './describeError'
import { useI18n } from './useI18n'

/**
 * Under the empty card of a direct chat in the clear: encrypt it before the
 * first message, for good, as the switch of its info does (Dxxx, D203).
 */
export function EncryptDirectChat({
  roomId
}: {
  roomId: string
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const encrypt = useMutation({
    mutationFn: async () => {
      const result = await app.rooms.encryptRoom(roomId, 'pointer')
      if (!result.ok) throw new Error(result.error)
    }
  })
  return (
    <Stack gap={1} align="center">
      <Button
        variant="outlined"
        startIcon={<Icon icon={Key} />}
        disabled={encrypt.isPending}
        data-testid="empty-encrypt"
        onClick={() => {
          encrypt.mutate()
        }}
      >
        {t('header.congratsEncrypt')}
      </Button>
      <Typography variant="caption" color="text.secondary">
        {t('info.encryptedDirectHelp')}
      </Typography>
      {encrypt.error ? (
        <Alert severity="error" role="alert">
          {t('settings.failed', {
            reason: describeError(t, encrypt.error.message)
          })}
        </Alert>
      ) : null}
    </Stack>
  )
}
