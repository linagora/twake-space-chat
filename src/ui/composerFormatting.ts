import { type ChatApp } from '@/app/createChatApp'
import { type ComposerProps } from '@/ds/Composer/Composer'

import { type Translate } from './useI18n'

/** The formatting toolbar of a composer, in a room or a thread. */
export function composerFormatting(
  t: Translate,
  app: { tracking: Pick<ChatApp['tracking'], 'trackUiAction'> },
  roomId: string
): NonNullable<ComposerProps['formatting']> {
  return {
    label: t('format.toolbar'),
    labelFor: format => t(`format.${format}`),
    moreLabel: t('format.more'),
    codeLabel: t('format.codeField'),
    removeCodeLabel: t('format.removeCode'),
    linkDialog: {
      title: t('format.linkDialog.title'),
      textLabel: t('format.linkDialog.text'),
      urlLabel: t('format.linkDialog.url'),
      invalidLabel: t('format.linkDialog.invalid'),
      confirmLabel: t('format.linkDialog.confirm'),
      cancelLabel: t('common.cancel')
    },
    onFormat: (format, input) => {
      app.tracking.trackUiAction({
        name: 'text_formatted',
        roomId,
        format,
        input
      })
    }
  }
}
