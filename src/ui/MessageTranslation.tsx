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

type ManualTranslation =
  Answered | { status: 'working'; text: string; last: Answered | null }

const subscribeNothing = (): (() => void) => () => undefined
const never = (): boolean => false

function useOnScreen(eventId: string, isActive: boolean): boolean {
  const [isOn, setIsOn] = useState(false)
  useEffect(() => {
    if (!isActive) return
    const element = document.getElementById(`message-${eventId}`)
    return element ? watchOnScreen(element, setIsOn) : undefined
  }, [eventId, isActive])
  return isActive && isOn
}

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

function translationOf(
  entry: AutoTranslation | undefined,
  text: string
): MessageTranslationState | null {
  return entry && entry.status !== 'none' && entry.text === text ? entry : null
}

function answerOf(
  text: string,
  translation: string | null,
  last: Answered | null
): Answered | null {
  if (translation !== null) return { status: 'done', text, translation }
  return last && { ...last, status: 'original' }
}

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
      setState(current => (current === working ? answered : current))
    },
    keep: status => {
      if (own && own.status !== 'working') setState({ ...own, status })
    }
  }
}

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
    if (autoTranslate) keepChoice(eventId, text, status)
  }
  return {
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

export function TranslatedText({
  translation,
  children
}: {
  translation: MessageTranslationState | null
  children: ReactNode
}): ReactElement {
  const { t } = useI18n()
  if (translation?.status === 'done') {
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

function showsMark(
  translation: MessageTranslationState | null
): translation is MessageTranslationState {
  return translation !== null && translation.status !== 'working'
}

/**
 * The `beforeTime` slot of a bubble: the mark, or null when none shows, so
 * that the bubble does not count an empty element as a mark.
 */
export function translationMarkOf(
  translation: ReturnType<typeof useMessageTranslation>
): ReactElement | null {
  return showsMark(translation.shown) ? (
    <TranslationMark
      translation={translation.shown}
      onShowOriginal={translation.showOriginal}
      onShowTranslation={translation.showTranslation}
    />
  ) : null
}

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
  if (!showsMark(translation)) return null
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
