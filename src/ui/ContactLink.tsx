import { type ReactElement } from 'react'

import { Icon, LinkOut } from '@linagora/twake-icons'
import { Button } from '@linagora/twake-mui'

import { useI18n } from './useI18n'

export function ContactLink({ url }: { url: string }): ReactElement {
  const { t } = useI18n()
  return (
    <Button
      component="a"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      endIcon={<Icon icon={LinkOut} size={12} />}
      data-testid="contact-link"
    >
      {t('login.contact', { site: new URL(url).hostname })}
    </Button>
  )
}
