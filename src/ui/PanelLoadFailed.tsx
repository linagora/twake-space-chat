import { useId, type ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogTitle,
  Typography
} from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from './useI18n'

/**
 * Stands for a panel whose chunk did not load; only a new page gets it back, a
 * failed `lazy` stays failed. A panel its host closes (`onClose`) stays a
 * dialog, and its Close is the host's. A screen, a call or a picker has no such
 * way back: the notice takes its place, in the page.
 */
export function PanelLoadFailed({
  onClose
}: {
  onClose?: () => void
}): ReactElement {
  const { t } = useI18n()
  const titleId = useId()
  const retry = (
    <Button
      size="small"
      data-testid="panel-load-retry"
      onClick={() => {
        window.location.reload()
      }}
    >
      {t('common.retry')}
    </Button>
  )
  if (!onClose)
    return (
      <Stack
        padding={3}
        gap={1}
        align="center"
        textAlign="center"
        data-testid="panel-load-failed"
      >
        <Typography role="alert" variant="body2">
          {t('common.panelLoadFailed')}
        </Typography>
        {retry}
      </Stack>
    )
  // Never the click, nor MUI's (event, reason): a host reads its arguments as
  // how its panel ended (the outcome of « Schedule a meeting »)
  const close = (): void => {
    onClose()
  }
  return (
    <Dialog
      open
      aria-labelledby={titleId}
      data-testid="panel-load-failed"
      onClose={close}
    >
      <DialogTitle id={titleId}>{t('common.panelLoadFailed')}</DialogTitle>
      <DialogActions>
        <Button size="small" data-testid="panel-load-close" onClick={close}>
          {t('common.close')}
        </Button>
        {retry}
      </DialogActions>
    </Dialog>
  )
}
