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

const PersonalizeSteps = lazy(
  orLoadFailed<ComponentProps<typeof PersonalizeStepsType>>(() =>
    import('./PersonalizeSteps').then(module => ({
      default: module.PersonalizeSteps
    }))
  )
)

function readSeen(): string[] | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEYS.personalized)
    return stored === null ? [] : parseSeenSteps(stored)
  } catch {
    return null
  }
}

function writeSeen(all: readonly string[]): void {
  try {
    localStorage.setItem(STORAGE_KEYS.personalized, JSON.stringify(all))
  } catch {
    // Asked again on the next visit
  }
}

export function PersonalizeDialog(): ReactElement | null {
  const { app, accountKey } = useChatApp()
  const [local] = useState(readSeen)
  const isPhone = useIsPhone()
  const account = useQuery({
    ...personalizedStepsQuery(app, accountKey),
    enabled: local !== null
  })
  if (local === null || account.data === undefined) return null
  const seen = unionSteps(local, account.data)
  const steps = PERSONALIZE_STEPS.filter(
    id => !seen.includes(id) && !(isPhone && id === 'composer-choice-2')
  )
  if (steps.length === 0) return null
  return (
    <Suspense fallback={null}>
      <PersonalizeSteps initialSteps={steps} seen={seen} onSeen={writeSeen} />
    </Suspense>
  )
}
