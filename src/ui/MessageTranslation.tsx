import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactElement,
  type ReactNode
} from 'react'

import { Typography } from '@linagora/twake-mui'

import { type ScribePrompt } from '@/domain/scribe'
import { AssistantIcon } from '@/ds/AssistantIcon/AssistantIcon'
import { TimeMark } from '@/ds/MessageBubble/TimeMark'
import { RichText } from '@/ds/RichText/RichText'

import {
  keepChoice,
  readAutoTranslation,
  requestAutoTranslation,
  subscribeAutoTranslations,
  watchOnScreen,
  type AutoTranslateJob,
  type AutoTranslation,
  type MessageTranslationState
} from './autoTranslate'
import { useI18n } from './useI18n'
import { isUserThere, subscribeUserThere } from './useReadOnScreen'

type Answered = Exclude<MessageTranslationState, { status: 'working' }>

/** Asked by hand; while working, `last` is the answer to offer if it fails. */
type ManualTranslation =
  Answered | { status: 'working'; text: string; last: Answered | null }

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
  return translationOf(entry, text)
}

/**
 * The translation the store holds for the text as it is now. Edited since:
 * the new original shows, never translated again by itself.
 */
function translationOf(
  entry: AutoTranslation | undefined,
  text: string
): MessageTranslationState | null {
  return entry && entry.status !== 'none' && entry.text === text ? entry : null
}

/**
 * What a request leaves: its translation, or, when it failed, the previous one
 * (`last`) put aside.
 */
function answerOf(
  text: string,
  translation: string | null,
  last: Answered | null
): Answered | null {
  if (translation !== null) return { status: 'done', text, translation }
  return last && { ...last, status: 'original' }
}

/**
 * The translation asked by hand, for useMessageTranslation: kept in a
 * `useState`, so it lives as long as the bubble.
 *
 * How it works: the answer is kept only while its request is still the last
 * one (a later pick wins); a request that fails puts the previous translation
 * aside, still offered. `own` is derived during render: a translation of
 * another text (the message was edited since) is dropped.
 *
 * @returns `own`, the translation of this text; `ask`, which requests one;
 * `keep`, which shows it or puts it aside.
 */
function useManualTranslation(text: string): {
  own: ManualTranslation | null
  ask: (request: () => Promise<string | null>) => Promise<void>
  keep: (status: Answered['status']) => void
} {
  const [state, setState] = useState<ManualTranslation | null>(null)
  const own = state?.text === text ? state : null
  return {
    own,
    ask: async request => {
      const last = own?.status === 'working' ? own.last : own
      const working: ManualTranslation = { status: 'working', text, last }
      setState(working)
      const translation = await request()
      const answered = answerOf(text, translation, last)
      // A later pick came first: this answer is dropped
      setState(current => (current === working ? answered : current))
    },
    keep: status => {
      if (own && own.status !== 'working') setState({ ...own, status })
    }
  }
}

/**
 * The translation of one message by the Scribe, for the reader alone: held in
 * the state of its bubble, so that a translation redraws that bubble only,
 * never the list, and is gone once the bubble is (another room, a reload).
 *
 * How it works: a translation asked by hand (useManualTranslation) wins over
 * the automatic one (useAutoTranslation). « Original » only puts it aside:
 * `showTranslation` shows it again without asking the Scribe.
 *
 * Used by: MessageItem; ImageAlbum, once for its caption.
 *
 * The choice between the automatic translation (D617) and the original is
 * kept by its store for the tab: it is never shown again by itself after
 * « Original ».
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
  showTranslation: () => void
} {
  const manual = useManualTranslation(text)
  const pick = translate
    ? (prompt: ScribePrompt): void => {
        void manual.ask(() => translate(prompt))
      }
    : undefined
  const auto = useAutoTranslation(eventId, text, autoTranslate)
  const choose = (status: Answered['status']): void => {
    manual.keep(status)
    // Also when it was never translated by itself: kept in its language
    if (autoTranslate) keepChoice(eventId, text, status)
  }
  return {
    // A translation asked by hand wins over the automatic one
    shown: manual.own ?? auto,
    pick,
    showOriginal: () => {
      choose('original')
    },
    showTranslation: () => {
      choose('done')
    }
  }
}

/**
 * The text of a bubble, or its translation: upright, in place of the text, as
 * any message (its way back is `TranslationMark`, in the row of the time);
 * while the Scribe works, the original with « Scribe is translating… » under
 * it.
 *
 * Used by: MessageItem and AlbumCaption, around their RichText.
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
      {translation?.status === 'working' ? (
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
 * The mark of a message that has a translation: the icon of the Scribe (the
 * one of the composer, in its primary blue) and one word, in one button named
 * by its tooltip too (D826). While the translation shows, « Original »
 * (« Translated by Scribe · Show original ») brings the original back; then
 * « Translate » (« Translate · Show translation by Scribe ») shows the same
 * translation again. Nothing without a translation.
 *
 * How it works: both are the same element at the same place, so React keeps
 * the button, and the keyboard focus on it, from one to the other.
 *
 * Used by: MessageItem and ImageAlbum, as the `beforeTime` of their
 * MessageBubble.
 */
export function TranslationMark({
  translation,
  onShowOriginal,
  onShowTranslation
}: {
  translation: MessageTranslationState | null
  onShowOriginal: () => void
  onShowTranslation: () => void
}): ReactElement | null {
  const { t } = useI18n()
  if (!translation || translation.status === 'working') return null
  const isShown = translation.status === 'done'
  return (
    <TimeMark
      label={t(
        isShown ? 'scribe.originalTooltip' : 'scribe.translateAgainTooltip'
      )}
      icon={<AssistantIcon size={14} />}
      data-testid={
        isShown ? 'message-show-original' : 'message-show-translation'
      }
      onClick={isShown ? onShowOriginal : onShowTranslation}
    >
      {t(isShown ? 'scribe.original' : 'scribe.translateAgain')}
    </TimeMark>
  )
}
