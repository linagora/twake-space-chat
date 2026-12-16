import { type ReactElement, type ReactNode } from 'react'

import { type ComposerStyle } from '@/domain/composerStyle'
import { Composer } from '@/ds/Composer/Composer'
import { InertPreview } from '@/ds/InertPreview/InertPreview'

import { useChatApp } from './chatAppContext'
import { composerFormatting } from './composerFormatting'
import { useI18n } from './useI18n'

/**
 * What a choice of « Message field » looks like: the real composer of the app
 * in that layout, inert (it takes no focus and sends nothing). Empty, or
 * holding `initialText` with `above` drawn over it (« Markdown preview »: the
 * message formatted).
 *
 * Used by: ComposerStyleChoices, MarkdownPreviewCards.
 */
export function ComposerStylePreview({
  composerStyle,
  initialText,
  above,
  testId = 'composer-style-preview'
}: {
  composerStyle: ComposerStyle
  initialText?: string
  above?: ReactNode
  testId?: string
}): ReactElement {
  const { t } = useI18n()
  const { app } = useChatApp()
  return (
    <InertPreview data-testid={testId} data-composer-style={composerStyle}>
      {above}
      <Composer
        plain
        layout={composerStyle}
        placeholder={t('chat.composer')}
        attachLabel={t('chat.attach')}
        sendLabel={t('common.send')}
        initialText={initialText}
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
