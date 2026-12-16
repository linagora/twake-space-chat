import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useLocation } from 'react-router'

import { useAccountCount } from '@/app/sessionContext'
import { composerArm } from '@/domain/composerArm'
import { STORAGE_KEYS } from '@/domain/extensions'

import { useChatApp } from './chatAppContext'
import { readDisplayPreferences } from './displayPreferences'
import {
  autoplayQuery,
  autoTranslateQuery,
  composerStyleQuery
} from './queries'
import { buildSettingsSnapshot, isoWeekOf } from './settingsSnapshot'
import { useAutoplay } from './useAutoplay'
import { useThemeMode } from './useThemeMode'

/**
 * Keeps this week as told; false when it already was, or when the storage is
 * blocked: a browser that cannot keep the week would tell it on every load.
 */
function claimWeek(week: string): boolean {
  try {
    if (localStorage.getItem(STORAGE_KEYS.analyticsSnapshot) === week) {
      return false
    }
    localStorage.setItem(STORAGE_KEYS.analyticsSnapshot, week)
    return true
  } catch {
    return false
  }
}

const isInstalled = (): boolean =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(display-mode: standalone)').matches

/**
 * Tells the options of Settings › Personalization chosen on this browser
 * (`settings_snapshot`), once per ISO week, only after a yes (D805).
 *
 * How it works: TanStack Query reads the choices kept in the account data
 * (autoplay, composer, automatic translation); an Effect waits until all of
 * them answered, so the event carries the choices and not the defaults, then
 * keeps the week in localStorage and sends. A query that fails sends nothing
 * this load. The display choices are those of this device (localStorage).
 *
 * Used by: PageViews.
 */
export function useSettingsSnapshot(isGranted: boolean): void {
  const { app, accountKey, userId } = useChatApp()
  const isEmbedded = useLocation().pathname.startsWith('/embed/')
  const themeMode = useThemeMode().mode
  const accountCount = useAccountCount()
  const isAutoplay = useAutoplay()
  const autoplay = useQuery(autoplayQuery(app, accountKey))
  const composer = useQuery(composerStyleQuery(app, accountKey))
  const translate = useQuery(autoTranslateQuery(app, accountKey))
  const isReady =
    autoplay.isSuccess && composer.isSuccess && translate.isSuccess
  // Defined once ready; the fallbacks only satisfy the types
  const composerStyle = composer.data ?? 'new'
  const autoTranslate = translate.data ?? null
  useEffect(() => {
    if (!isGranted || !isReady || !claimWeek(isoWeekOf(new Date()))) return
    app.tracking.trackUiAction(
      buildSettingsSnapshot({
        display: readDisplayPreferences(),
        themeMode,
        isAutoplay,
        composerStyle,
        composerArm: composerArm(userId),
        autoTranslate,
        userAgent: navigator.userAgent,
        isInstalled: isInstalled(),
        isEmbedded,
        accountCount,
        viewportWidth: window.innerWidth,
        screenWidth: window.screen.width
      })
    )
  }, [
    app,
    isGranted,
    isReady,
    themeMode,
    isAutoplay,
    composerStyle,
    userId,
    autoTranslate,
    isEmbedded,
    accountCount
  ])
}
