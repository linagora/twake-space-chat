import { type ReactElement } from 'react'

import { Check, Copy, Icon } from '@linagora/twake-icons'

import { IconAction } from '@/ds/IconAction/IconAction'

import { useChatApp } from './chatAppContext'
import { useCopy } from './useCopy'
import { useI18n } from './useI18n'

const LABEL = { username: 'Username', phone: 'Phone', email: 'Email' } as const

/** A copy button beside a field of the card of a person (D188). */
export function CopyAction({
  text,
  field
}: {
  text: string
  field: 'username' | 'phone' | 'email'
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  const { isCopied, copy } = useCopy()
  return (
    <IconAction
      size="small"
      label={
        isCopied
          ? t(`info.copied${LABEL[field]}`)
          : t(`info.copy${LABEL[field]}`)
      }
      data-testid={`copy-${field}`}
      onClick={() => {
        app.tracking.trackUiAction({
          name: 'contact_field_copied',
          field,
          input: 'pointer'
        })
        void copy(text)
      }}
    >
      <Icon icon={isCopied ? Check : Copy} />
    </IconAction>
  )
}
