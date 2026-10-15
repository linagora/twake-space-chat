import { type ReactElement, type ReactNode } from 'react'

import { Account, Icon, Mail, Phone, Send } from '@linagora/twake-icons'

import { isEmbedded } from '@/app/embedSignIn'
import { type Contact } from '@/domain/contact'
import { IconAction } from '@/ds/IconAction/IconAction'
import { PanelCard, type PanelSection } from '@/ds/PanelCard/PanelCard'

import { CopyAction } from './CopyAction'
import { composeMail } from './MailCompose'
import { useChatApp } from './chatAppContext'
import { useI18n } from './useI18n'
import { usePerson } from './usePerson'

/**
 * The white card of a person (Contact info, D188): Matrix id, phone and
 * e-mail (what ToM knows), each with its copy button, the e-mail with a
 * button that writes to it (D65), then `children` rows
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
                icon: <Icon icon={Mail} />,
                content: email,
                action: (
                  <>
                    <SendMailAction to={email} />
                    <CopyAction text={email} field="email" />
                  </>
                )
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

/** A new e-mail to the person, in Twake Mail (D65). */
function SendMailAction({ to }: { to: string }): ReactElement {
  const { t } = useI18n()
  const { app, twakeMailUrl } = useChatApp()
  return (
    <IconAction
      size="small"
      label={t('profile.sendEmail')}
      data-testid="send-email"
      onClick={() => {
        const isInWindow = composeMail(twakeMailUrl ?? null, to, {
          canCompose: app.mailComposer?.isSignedIn() ?? false,
          isEmbedded: isEmbedded()
        })
        app.tracking.trackUiAction({
          name: 'profile_email_opened',
          hasTwakeMail: twakeMailUrl !== null && twakeMailUrl !== undefined,
          isInWindow,
          input: 'pointer'
        })
      }}
    >
      <Icon icon={Send} />
    </IconAction>
  )
}
