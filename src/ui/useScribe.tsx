import { useQuery } from '@tanstack/react-query'

import {
  AiText,
  Discuss,
  Expand,
  Globe,
  Hand,
  Icon,
  List,
  Narrow,
  Work
} from '@linagora/twake-icons'

import { SCRIBE_OPTIONS, type ScribePrompt } from '@/domain/scribe'
import { type ComposerProps } from '@/ds/Composer/Composer'
import { Smiley } from '@/ds/icons'

import { useChatApp } from './chatAppContext'
import { roomListQuery } from './queries'
import { useI18n } from './useI18n'

// The options of the menus; any other shows the AI text icon
const OPTION_ICONS: Partial<Record<string, typeof AiText>> = {
  'make-shorter': Narrow,
  'expand-context': Expand,
  emojify: Smiley,
  'transform-to-bullets': List,
  'change-tone-professional': Work,
  'change-tone-casual': Discuss,
  'change-tone-polite': Hand,
  'translate-french': Globe,
  'translate-english': Globe,
  'translate-russian': Globe,
  'translate-vietnamese': Globe,
  'translate-german': Globe,
  'translate-spanish': Globe,
  'translate-italian': Globe,
  'translate-mongolian': Globe
}

/**
 * The Scribe of the composer (D53): an option rewrites the text being
 * written at once, through the AI of Twake Assistant; a failure goes to
 * `report` in words. The first use of the page signs in to the Twake SSO,
 * silently in a hidden frame, never a popup: the page and the text stay, the
 * option runs once signed in.
 */
export function useScribe(
  roomId: string,
  report: (problem: string | null) => void
): ComposerProps['scribe'] {
  const { t } = useI18n()
  const { app, accountKey } = useChatApp()
  const { data: rooms } = useQuery(roomListQuery(app, accountKey))
  const scribe = app.scribe
  const isEncrypted =
    rooms?.find(entry => entry.room.id === roomId)?.room.isEncrypted === true

  if (!scribe) return undefined
  return {
    label: t('scribe.label'),
    optionsLabel: t('scribe.options'),
    emptyHint: t('scribe.emptyHint'),
    // Only an encrypted room the owner allowed gets here: say where it goes
    ...(isEncrypted
      ? {
          notice: scribe.host()
            ? t('scribe.outside', { host: scribe.host() ?? '' })
            : t('scribe.outsideUnknown')
        }
      : {}),
    options: SCRIBE_OPTIONS,
    labelFor: name => t(`scribe.option.${name}`),
    iconFor: name => <Icon icon={OPTION_ICONS[name] ?? AiText} />,
    onPick: async (name, text) => {
      // One of the options above
      const prompt = name as ScribePrompt
      app.tracking.trackUiAction({
        name: 'scribe_used',
        roomId,
        prompt,
        input: 'pointer'
      })
      report(null)
      try {
        // Silent sign-in in a hidden frame, no popup: the page is still here
        if (!scribe.isSignedIn()) await scribe.signIn()
        if (!scribe.isSignedIn()) return null
        return await scribe.rewrite(roomId, prompt, text)
      } catch {
        report(t('scribe.failed'))
        return null
      }
    }
  }
}
