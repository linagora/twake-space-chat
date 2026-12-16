import { useQuery } from '@tanstack/react-query'
import {
  lazy,
  Suspense,
  useState,
  type ComponentProps,
  type ReactElement
} from 'react'

import { STORAGE_KEYS } from '@/domain/extensions'
import {
  PERSONALIZE_STEPS,
  parseSeenSteps,
  unionSteps
} from '@/domain/personalizedSteps'
import { useIsPhone } from '@/ds/Composer/rowButton'

import type { PersonalizeSteps as PersonalizeStepsType } from './PersonalizeSteps'
import { useChatApp } from './chatAppContext'
import { orLoadFailed } from './lazyPanels'
import { personalizedStepsQuery } from './queries'

// The questions stay out of the first page: their own chunk, loaded only when
// there is something to ask
const PersonalizeSteps = lazy(
  orLoadFailed<ComponentProps<typeof PersonalizeStepsType>>(() =>
    import('./PersonalizeSteps').then(module => ({
      default: module.PersonalizeSteps
    }))
  )
)

/**
 * The steps this browser has seen. Nothing stored: none. Blocked storage:
 * null, the dialog is never shown, as it could not be told from a first visit.
 */
function readSeen(): string[] | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.personalized)
    return stored === null ? [] : parseSeenSteps(stored)
  } catch {
    return null
  }
}

/** Kept here, with the other storage access of the first-run dialog. */
function writeSeen(all: readonly string[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.personalized, JSON.stringify(all))
  } catch {
    // Asked again on the next visit
  }
}

/**
 * The first visits ask how the app should look (D261), and a release that adds
 * a choice asks that choice alone, once. Each step has an id; the ids seen are
 * kept in the browser (`twake-chat.personalized`: `'1'` for the first three,
 * else a JSON list) and in the account data `app.twake.chat.personalized`, so
 * a new browser does not ask again. Nothing shows until the account data has
 * answered (or failed), so the dialog never flashes for who has seen it all.
 *
 * Used by: RoomsScreen.
 */
export function PersonalizeDialog(): ReactElement | null {
  const { app, accountKey } = useChatApp()
  // Read once: closing writes the storage, which must not close the dialog under the user
  const [local] = useState(readSeen)
  // Below 769 px the composer is always Modern: the step waits for a desktop
  const isPhone = useIsPhone()
  const account = useQuery({
    ...personalizedStepsQuery(app, accountKey),
    enabled: local !== null
  })
  if (local === null || account.data === undefined) return null
  const seen = unionSteps(local, account.data)
  const steps = PERSONALIZE_STEPS.filter(
    id => !seen.includes(id) && !(isPhone && id === 'composer-choice')
  )
  if (steps.length === 0) return null
  return (
    <Suspense fallback={null}>
      <PersonalizeSteps initialSteps={steps} seen={seen} onSeen={writeSeen} />
    </Suspense>
  )
}
