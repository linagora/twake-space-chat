import { type CallBackgroundEffect } from '@/domain/call'
import { ignoreExpected } from '@/domain/expected'
import { STORAGE_KEYS } from '@/domain/extensions'

/** The strengths of Meet (EffectsConfiguration.tsx): light 10, strong 20. */
export const BLUR_RADIUS = { 'blur-light': 10, 'blur-strong': 20 } as const

/**
 * The effect this browser keeps, in Meet's shape `{type:'blur',blurRadius}`.
 * Blocked storage, a damaged value or another radius read as none.
 */
export function readBackgroundEffect(): CallBackgroundEffect {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.callBackground)
    const kept = raw
      ? (JSON.parse(raw) as { type?: string; blurRadius?: number } | null)
      : null
    if (kept?.type !== 'blur') return 'none'
    return (
      (Object.keys(BLUR_RADIUS) as (keyof typeof BLUR_RADIUS)[]).find(
        effect => BLUR_RADIUS[effect] === kept.blurRadius
      ) ?? 'none'
    )
  } catch (error) {
    ignoreExpected(
      error,
      'blocked storage or a damaged value reads as no effect'
    )
    return 'none'
  }
}

/** Keeps the choice for the next calls; none removes it. A blocked storage keeps nothing. */
export function keepBackgroundEffect(effect: CallBackgroundEffect): void {
  try {
    if (effect === 'none') localStorage.removeItem(STORAGE_KEYS.callBackground)
    else
      localStorage.setItem(
        STORAGE_KEYS.callBackground,
        JSON.stringify({ type: 'blur', blurRadius: BLUR_RADIUS[effect] })
      )
  } catch (error) {
    ignoreExpected(error, 'blocked storage only loses the choice')
    // Nothing kept
  }
}
