import { type ReactElement } from 'react'

import { type ComposerStyle } from '@/domain/composerStyle'
import { Composer } from '@/ds/Composer/Composer'
import { InertPreview } from '@/ds/InertPreview/InertPreview'

import { useChatApp } from './chatAppContext'
import { composerFormatting } from './composerFormatting'
import { useI18n } from './useI18n'

/**
 * What a choice of « Message field » looks like: the real composer of the app
 * in that layout, empty and inert (it takes no focus and sends nothing).
 *
 * Used by: ComposerStyleCards.
 */
export function ComposerStylePreview({
  composerStyle
}: {
  composerStyle: ComposerStyle
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  return (
    <InertPreview
      data-testid="composer-style-preview"
      data-composer-style={composerStyle}
    >
      <Composer
        plain
        layout={composerStyle}
        placeholder={t('chat.composer')}
        attachLabel={t('chat.attach')}
        sendLabel={t('common.send')}
        expandLabel={t('chat.expandComposer')}
        onSend={() => undefined}
        onAttach={() => undefined}
        formatting={composerFormatting(t, app, '')}
        emoji={{
          buttonLabel: t('emoji.insert'),
          picker: () => <span />
        }}
      />
    </InertPreview>
  )
}
