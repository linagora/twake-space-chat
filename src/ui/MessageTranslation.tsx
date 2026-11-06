import { useState, type ReactElement, type ReactNode } from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { type ScribePrompt } from '@/domain/scribe'
import { RichText } from '@/ds/RichText/RichText'
import { Stack } from '@/ds/Stack/Stack'

import { useI18n } from './useI18n'

/** The translation of one text: asked, or there. */
export type MessageTranslationState =
  | { status: 'working'; text: string }
  | { status: 'done'; text: string; translation: string }

/**
 * The translation of one message by the Scribe, for the reader alone: held in
 * the state of its bubble, so that a translation redraws that bubble only,
 * never the list, and is gone once the bubble is (another room, a reload).
 *
 * How it works: `pick` keeps what it asked for in a `useState`; the answer is
 * kept only while that request is still the last one (a later pick or « Show
 * original » wins). `shown` is derived during render: a translation of
 * another text (the message was edited since) is dropped, the new original
 * shows.
 *
 * Used by: MessageItem.
 *
 * @param text The text of the message as it is now.
 * @param translate `MessageActions.translate`; absent, nothing to pick.
 */
export function useMessageTranslation(
  text: string,
  translate: ((prompt: ScribePrompt) => Promise<string | null>) | undefined
): {
  shown: MessageTranslationState | null
  pick: ((prompt: ScribePrompt) => void) | undefined
  showOriginal: () => void
} {
  const [state, setState] = useState<MessageTranslationState | null>(null)
  const run = async (
    prompt: ScribePrompt,
    ask: (prompt: ScribePrompt) => Promise<string | null>
  ): Promise<void> => {
    const working: MessageTranslationState = { status: 'working', text }
    setState(working)
    const translation = await ask(prompt)
    // A later pick, or « Show original », came first: this answer is dropped
    setState(current =>
      current !== working
        ? current
        : translation === null
          ? null
          : { status: 'done', text, translation }
    )
  }
  const pick = translate
    ? (prompt: ScribePrompt): void => {
        void run(prompt, translate)
      }
    : undefined
  return {
    shown: state?.text === text ? state : null,
    pick,
    showOriginal: () => {
      setState(null)
    }
  }
}

/**
 * The text of a bubble, or its translation: in italics in place of the text,
 * « Translated by Scribe » and a button back to the original under it; while
 * the Scribe works, the original with « Translating… » under it.
 *
 * Used by: MessageItem, around its RichText.
 *
 * @param children The original text, as the bubble draws it.
 */
export function TranslatedText({
  translation,
  onShowOriginal,
  children
}: {
  translation: MessageTranslationState | null
  onShowOriginal: () => void
  children: ReactNode
}): ReactElement {
  const { t } = useI18n()
  if (translation?.status !== 'done') {
    return (
      <>
        {children}
        {translation ? (
          <Typography
            variant="caption"
            color="text.secondary"
            role="status"
            component="div"
          >
            {t('scribe.translating')}
          </Typography>
        ) : null}
      </>
    )
  }
  return (
    <>
      {/* A bare <em>, italics, as a browser shows a page it translated: the
          `inherit` variant of Typography sets `font: inherit`, which would
          take the italics back */}
      <em>
        {/* Its lines and web links as those of a text; never its HTML */}
        <RichText html={null} text={translation.translation} />
      </em>
      <Stack direction="row" align="center" gap={1} wrap>
        <Typography variant="caption" color="text.secondary">
          {t('scribe.translatedBy')}
        </Typography>
        <Button
          size="small"
          data-testid="message-show-original"
          onClick={onShowOriginal}
        >
          {t('scribe.showOriginal')}
        </Button>
      </Stack>
    </>
  )
}
