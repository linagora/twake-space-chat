import { useEffect, useEffectEvent, useId, useRef, useState } from 'react'
import type { ReactElement } from 'react'

import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle
} from '@linagora/twake-mui'

import { BUILD_ID } from '@/app/config'
import {
  CHECK_VERSION_EVENT,
  fetchServedBuild,
  isNewBuild
} from '@/app/newVersion'
import { useOpenedOnce } from '@/ds/useOpenedOnce'

import { useI18n } from './useI18n'

const MINUTE = 60_000

/**
 * Runs `check` every `intervalMs`, and whenever the tab may have missed a
 * deployment: it gets the focus, becomes visible again, comes back online,
 * or a lazy chunk failed to load (`CHECK_VERSION_EVENT`). Not at mount: the
 * page just loaded is the served build. `useEffectEvent` keeps the listeners
 * and the timer in place while `check` changes with each render.
 */
function useVersionChecks(
  check: () => Promise<void>,
  intervalMs: number
): void {
  const onCheck = useEffectEvent(check)
  useEffect(() => {
    const run = (): void => {
      void onCheck()
    }
    const onVisible = (): void => {
      if (document.visibilityState === 'visible') run()
    }
    const timer = window.setInterval(run, intervalMs)
    const events = ['focus', 'online', CHECK_VERSION_EVENT]
    for (const name of events) window.addEventListener(name, run)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      for (const name of events) window.removeEventListener(name, run)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [intervalMs])
}

/**
 * « New version available »: offers a reload to a tab that runs an older
 * build than the one the server serves now (DECISION.md D594), compared by
 * the build id of the bundle (`BUILD_ID`) and of `/version.json`. « Later »
 * closes it, and it is not offered again for `snoozeMs`. Mounted once on
 * every page, standalone and under `/embed/`, where the dialog renders on the
 * overlay of Twake Space like any other.
 *
 * Used by: RoomsScreen.
 */
export function NewVersionDialog({
  running = BUILD_ID,
  fetchServed = fetchServedBuild,
  reload = () => {
    window.location.reload()
  },
  intervalMs = 10 * MINUTE,
  snoozeMs = 30 * MINUTE
}: {
  running?: string
  fetchServed?: () => Promise<string | null>
  reload?: () => void
  intervalMs?: number
  snoozeMs?: number
}): ReactElement | null {
  const { t } = useI18n()
  const titleId = useId()
  const [isOpen, setIsOpen] = useState(false)
  // A time, read only in events: never drawn, so a ref, not state
  const snoozedUntil = useRef(0)

  useVersionChecks(async () => {
    if (isOpen || Date.now() < snoozedUntil.current) return
    // A check that fails is no new build; the next one asks again
    const served = await fetchServed().catch(() => null)
    if (isNewBuild(running, served)) setIsOpen(true)
  }, intervalMs)

  const later = (): void => {
    snoozedUntil.current = Date.now() + snoozeMs
    setIsOpen(false)
  }

  // Built at its first opening: it waits, closed, on every page
  if (!useOpenedOnce(isOpen)) return null
  return (
    <Dialog
      open={isOpen}
      onClose={later}
      size="small"
      aria-labelledby={titleId}
      data-testid="new-version-dialog"
    >
      <DialogTitle id={titleId}>{t('newVersion.title')}</DialogTitle>
      <DialogContent>
        <DialogContentText>{t('newVersion.body')}</DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button data-testid="new-version-later" onClick={later}>
          {t('newVersion.later')}
        </Button>
        <Button
          variant="contained"
          color="primary"
          data-testid="new-version-reload"
          onClick={reload}
        >
          {t('newVersion.reload')}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
