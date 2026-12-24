import { type ReactElement } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { Button } from '@linagora/twake-mui'

import { Stack } from '@/ds/Stack/Stack'

import { useChatApp } from './chatAppContext'
import { createPath } from './createPath'
import { useI18n } from './useI18n'

export function SwitcherCreate({
  name,
  onChosen
}: {
  name: string
  onChosen: () => void
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  return (
    <Stack direction="row" paddingX={1.5} paddingY={1}>
      <Button
        data-testid="switcher-create"
        onClick={() => {
          app.tracking.trackUiAction({
            name: 'quick_switcher_create_chosen',
            input: 'pointer'
          })
          void navigate(createPath('group', pathname, { name }))
          onChosen()
        }}
      >
        {t('switcher.create', { name })}
      </Button>
    </Stack>
  )
}
