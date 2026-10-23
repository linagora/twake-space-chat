import { type ReactElement, type ReactNode } from 'react'

import { Account, Icon, Email, Phone } from '@linagora/twake-icons'
import { Button } from '@linagora/twake-mui'

import { type Contact } from '@/domain/contact'
import { PanelCard, type PanelSection } from '@/ds/PanelCard/PanelCard'

import { CopyAction } from './CopyAction'
import { useComposeMail } from './MailCompose'
import { useI18n } from './useI18n'
import { usePerson } from './usePerson'

/**
 * The white card of a person (Contact info, D188): Matrix id, phone and
 * e-mail (what ToM knows), each with its copy button, then `children` rows
 * (`PanelAction`).
 */
export function ContactCard({
  userId,
  person: given,
  extraSections = [],
  children
}: {
  userId: string
  /** Already read by the caller (a profile reads it again at each opening). */
  person?: Contact | null
  extraSections?: PanelSection[]
  children?: ReactNode
}): ReactElement | null {
  const { t } = useI18n()
  const read = usePerson(userId)
  const person = given === undefined ? read : given
  const phone = person?.phones[0]
  const email = person?.emails[0]
  const composeMail = useComposeMail()
  return (
    <PanelCard
      sections={[
        {
          title: t('profile.username'),
          icon: <Icon icon={Account} />,
          content: userId,
          action: <CopyAction text={userId} field="username" />
        },
        ...(phone
          ? [
              {
                title: t('profile.phone'),
                icon: <Icon icon={Phone} />,
                content: phone,
                action: <CopyAction text={phone} field="phone" />
              }
            ]
          : []),
        ...(email
          ? [
              {
                title: t('profile.email'),
                icon: <Icon icon={Email} />,
                content: (
                  <>
                    {email}
                    <div>
                      <Button
                        size="small"
                        data-testid="profile-email-send"
                        onClick={() => {
                          composeMail(email)
                        }}
                      >
                        {t('profile.sendEmail')}
                      </Button>
                    </div>
                  </>
                ),
                action: <CopyAction text={email} field="email" />
              }
            ]
          : []),
        ...extraSections
      ]}
    >
      {children}
    </PanelCard>
  )
}
