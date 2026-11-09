import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode
} from 'react'

import { Button, Typography } from '@linagora/twake-mui'

import { type ScribePrompt } from '@/domain/scribe'
import { RichText } from '@/ds/RichText/RichText'
import { Stack } from '@/ds/Stack/Stack'

import {
  keepOriginal,
  readAutoTranslation,
  requestAutoTranslation,
  subscribeAutoTranslations,
  watchOnScreen,
  type AutoTranslateJob
} from './autoTranslate'
import { useI18n } from './useI18n'
import { isUserThere, subscribeUserThere } from './useReadOnScreen'

/** The translation of one text: asked, or there. */
export type MessageTranslationState =
  | { status: 'working'; text: string }
  | { status: 'done'; text: string; translation: string }

const subscribeNothing = (): (() => void) => () => undefined
const never = (): boolean => false

/** Whether the bubble of `eventId` is on screen, watched only while `isActive`. */
function useOnScreen(eventId: string, isActive: boolean): boolean {
  const [isOn, setIsOn] = useState(false)
  useEffect(() => {
    if (!isActive) return
    // The anchor of the bubble, as the reads on screen find it
    const element = document.getElementById(`message-${eventId}`)
    return element ? watchOnScreen(element, setIsOn) : undefined
  }, [eventId, isActive])
  return isActive && isOn
}

/**
 * The automatic translation of one message (Dxxx), for useMessageTranslation.
 *
 * How it works: the tab-wide store of autoTranslate.ts is read with
 * useSyncExternalStore. Only a message never tried watches its bubble (one
 * shared IntersectionObserver) and, once on screen, whether the user is there
 * (useReadOnScreen's gate); both true, an Effect asks the store, which keeps
 * the brakes. Without `job` (setting off, room encrypted, text already in the
 * language) nothing is watched nor subscribed: no work at all.
 */
function useAutoTranslation(
  eventId: string,
  text: string,
  job: AutoTranslateJob | undefined
): MessageTranslationState | null {
  const entry = useSyncExternalStore(
    job ? subscribeAutoTranslations : subscribeNothing,
    () => (job ? readAutoTranslation(eventId) : undefined)
  )
  const isOnScreen = useOnScreen(eventId, job !== undefined && !entry)
  const isThere = useSyncExternalStore(
    isOnScreen ? subscribeUserThere : subscribeNothing,
    isOnScreen ? isUserThere : never
  )
  useEffect(() => {
    if (job && isOnScreen && isThere) {
      requestAutoTranslation(eventId, text, job)
    }
  }, [eventId, text, job, isOnScreen, isThere])
  // Edited since: the new original shows, never translated again by itself
  return entry && entry.status !== 'original' && entry.text === text
    ? entry
    : null
}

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
 * The automatic translation (Dxxx) comes from useAutoTranslation; « Show
 * original » ends it for that message.
 *
 * @param text The text of the message as it is now.
 * @param translate `MessageActions.translate`; absent, nothing to pick.
 * @param eventId The id of the message, key of the automatic translation.
 * @param autoTranslate `MessageActions.autoTranslate`; absent, never by itself.
 */
export function useMessageTranslation(
  text: string,
  translate: ((prompt: ScribePrompt) => Promise<string | null>) | undefined,
  eventId = '',
  autoTranslate?: AutoTranslateJob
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
  const auto = useAutoTranslation(eventId, text, autoTranslate)
  return {
    // A translation asked by hand wins over the automatic one
    shown: (state?.text === text ? state : null) ?? auto,
    pick,
    showOriginal: () => {
      setState(null)
      // Kept in its language, also when it was never translated by itself
      if (autoTranslate) keepOriginal(eventId, text)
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
