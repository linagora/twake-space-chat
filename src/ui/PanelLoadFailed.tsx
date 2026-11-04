import { useId, useState, type ReactElement } from 'react'

import { Button, Dialog, DialogActions, DialogTitle } from '@linagora/twake-mui'

import { useI18n } from './useI18n'

/**
 * Stands for a panel whose chunk did not load. A dialog, as a panel can be
 * anywhere: a popover, the main pane, nothing on screen yet. Only a new page
 * gets the chunk back: a failed `lazy` stays failed.
 */
export function PanelLoadFailed(): ReactElement {
  const { t } = useI18n()
  const titleId = useId()
  const [isOpen, setIsOpen] = useState(true)
  return (
    <Dialog
      open={isOpen}
      aria-labelledby={titleId}
      data-testid="panel-load-failed"
      onClose={() => {
        setIsOpen(false)
      }}
    >
      <DialogTitle id={titleId}>{t('common.panelLoadFailed')}</DialogTitle>
      <DialogActions>
        <Button
          data-testid="panel-load-close"
          onClick={() => {
            setIsOpen(false)
          }}
        >
          {t('common.close')}
        </Button>
        <Button
          data-testid="panel-load-retry"
          onClick={() => {
            window.location.reload()
          }}
        >
          {t('common.retry')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
