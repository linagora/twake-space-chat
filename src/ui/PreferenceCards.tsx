import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactElement } from 'react'

import { OptionCards } from '@linagora/twake-mui'

import { COMPOSER_STYLES, type ComposerStyle } from '@/domain/composerStyle'
import { markdownToHtml } from '@/domain/markdown'
import { ComposerPreview } from '@/ds/Composer/Preview'

import { BubbleAlignPreview } from './BubbleAlignPreview'
import { ComposerStylePreview } from './ComposerStylePreview'
import { SeenStylePreview } from './SeenStylePreview'
import { useChatApp } from './chatAppContext'
import {
  saveDisplayPreferences,
  SEEN_STYLES,
  useDisplayPreferences,
  type BubbleAlign,
  type DisplayPreferences
} from './displayPreferences'
import { composerStyleQuery } from './queries'
import { showToast } from './toasts'
import { useComposerStyle } from './useComposerStyle'
import { useI18n } from './useI18n'

const ALIGNS: readonly BubbleAlign[] = ['own-right', 'left']

function useDisplayChoice(): (
  setting: 'seen_style' | 'bubble_align' | 'markdown_preview',
  change: Partial<DisplayPreferences>,
  value: string
) => void {
  const { app } = useChatApp()
  return (setting, change, value) => {
    saveDisplayPreferences(change)
    app.tracking.trackUiAction({
      name: 'display_setting_changed',
      setting,
      value,
      input: 'pointer'
    })
  }
}

export function SeenStyleCards({
  testIdPrefix
}: {
  testIdPrefix: string
}): ReactElement {
  const { t } = useI18n()
  const display = useDisplayPreferences()
  const choose = useDisplayChoice()
  return (
    <OptionCards
      label={t('display.seenStyle')}
      value={display.seenStyle}
      choices={SEEN_STYLES.map(choice => ({
        value: choice,
        label: t(`display.seenStyleChoice.${choice}`),
        'data-testid': `${testIdPrefix}-${choice}`,
        preview: <SeenStylePreview seenStyle={choice} />
      }))}
      onChange={value => {
        const seenStyle = SEEN_STYLES.find(choice => choice === value)
        if (seenStyle) choose('seen_style', { seenStyle }, seenStyle)
      }}
    />
  )
}

export function BubbleAlignCards({
  testIdPrefix
}: {
  testIdPrefix: string
}): ReactElement {
  const { t } = useI18n()
  const display = useDisplayPreferences()
  const choose = useDisplayChoice()
  return (
    <OptionCards
      label={t('display.align')}
      value={display.bubbleAlign}
      choices={ALIGNS.map(align => ({
        value: align,
        label: t(
          align === 'left'
            ? 'display.alignChoice.left'
            : 'display.alignChoice.ownRight'
        ),
        'data-testid': `${testIdPrefix}-${align}`,
        preview: <BubbleAlignPreview align={align} />
      }))}
      onChange={value => {
        const bubbleAlign = ALIGNS.find(choice => choice === value)
        if (bubbleAlign) choose('bubble_align', { bubbleAlign }, bubbleAlign)
      }}
    />
  )
}

export function ComposerStyleChoices({
  testIdPrefix,
  value,
  onChange
}: {
  testIdPrefix: string
  value: ComposerStyle
  onChange: (style: ComposerStyle) => void
}): ReactElement {
  const { t } = useI18n()
  return (
    <OptionCards
      label={t('display.composerStyle')}
      value={value}
      choices={COMPOSER_STYLES.map(choice => ({
        value: choice,
        label: t(`display.composerStyleChoice.${choice}`),
        'data-testid': `${testIdPrefix}-${choice}`,
        preview: <ComposerStylePreview composerStyle={choice} />
      }))}
      onChange={picked => {
        const style = COMPOSER_STYLES.find(choice => choice === picked)
        if (style) onChange(style)
      }}
    />
  )
}

export function ComposerStyleCards({
  testIdPrefix
}: {
  testIdPrefix: string
}): ReactElement {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const queryClient = useQueryClient()
  const current = useComposerStyle()
  const save = useMutation({
    mutationFn: (style: ComposerStyle) =>
      app.notifications.saveComposerStyle(style, 'pointer', {
        source: 'settings',
        viewportWidth: window.innerWidth,
        screenWidth: window.screen.width
      }),
    onSuccess: result => {
      if (!result.ok)
        showToast({ message: t('composerStyle.failed'), isError: true })
    },
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: composerStyleQuery(app, accountKey).queryKey
      })
  })
  const style = save.isPending ? save.variables : current
  return (
    <ComposerStyleChoices
      testIdPrefix={testIdPrefix}
      value={style}
      onChange={picked => {
        save.mutate(picked)
      }}
    />
  )
}

export function MarkdownPreviewCards(): ReactElement {
  const { t } = useI18n()
  const display = useDisplayPreferences()
  const composerStyle = useComposerStyle()
  const choose = useDisplayChoice()
  const sample = t('display.markdownPreviewSample')
  return (
    <OptionCards
      label={t('display.markdownPreview')}
      value={display.markdownPreview ? 'on' : 'off'}
      choices={(['off', 'on'] as const).map(choice => ({
        value: choice,
        label: t(`display.markdownPreviewChoice.${choice}`),
        'data-testid': `markdown-preview-${choice}`,
        preview: (
          <ComposerStylePreview
            testId={`markdown-preview-picture-${choice}`}
            composerStyle={composerStyle}
            initialText={sample}
            above={
              choice === 'on' ? (
                <ComposerPreview
                  html={markdownToHtml(sample)}
                  text={sample}
                  shape={composerStyle === 'compact' ? 'pill' : 'tools'}
                  onEdit={() => undefined}
                />
              ) : null
            }
          />
        )
      }))}
      onChange={value => {
        const markdownPreview = value === 'on'
        choose('markdown_preview', { markdownPreview }, String(markdownPreview))
      }}
    />
  )
}
