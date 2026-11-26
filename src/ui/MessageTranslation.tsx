import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode
} from 'react'

import { Assistant, Icon } from '@linagora/twake-icons'
import { Typography } from '@linagora/twake-mui'

import { type ScribePrompt } from '@/domain/scribe'
import { TimeMark } from '@/ds/MessageBubble/TimeMark'
import { RichText } from '@/ds/RichText/RichText'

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
 * The automatic translation of one message (D617), for useMessageTranslation.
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
 * The automatic translation (D617) comes from useAutoTranslation; « Show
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
 * The text of a bubble, or its translation: upright, in place of the text, as
 * any message (its way back is `OriginalMark`, in the row of the time); while
 * the Scribe works, the original with « Scribe is translating… » under it.
 *
 * Used by: MessageItem, around its RichText.
 *
 * @param children The original text, as the bubble draws it.
 */
export function TranslatedText({
  translation,
  children
}: {
  translation: MessageTranslationState | null
  children: ReactNode
}): ReactElement {
  const { t } = useI18n()
  if (translation?.status === 'done') {
    // Its lines and web links as those of a text; never its HTML
    return <RichText html={null} text={translation.translation} />
  }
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

/**
 * The mark of a translated message: the icon of the Scribe (the one of the
 * composer, in its primary blue) and « Original », one button named
 * « Translated by Scribe · Show original » (its tooltip too, D826) that brings
 * the original back. Nothing while the message is not translated.
 *
 * Used by: MessageItem, as the `beforeTime` of its MessageBubble.
 */
export function OriginalMark({
  translation,
  onShowOriginal
}: {
  translation: MessageTranslationState | null
  onShowOriginal: () => void
}): ReactElement | null {
  const { t } = useI18n()
  if (translation?.status !== 'done') return null
  return (
    <TimeMark
      label={t('scribe.originalTooltip')}
      icon={<Icon icon={Assistant} size={14} />}
      data-testid="message-show-original"
      onClick={onShowOriginal}
    >
      {t('scribe.original')}
    </TimeMark>
  )
}
