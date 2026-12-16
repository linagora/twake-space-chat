/**
 * A width in four coarse buckets, never exact pixels (D805, D947). 769 px is
 * where the app leaves its phone layout; 1280 and 1680 split laptops from
 * larger screens.
 */
export type WidthBucket = 'under-769' | '769-1279' | '1280-1679' | '1680-up'

/**
 * The bucket of a width in CSS pixels; a value that is not a number (NaN)
 * counts as the smallest.
 *
 * Used by: buildSettingsSnapshot, makeSaveComposerStyle.
 */
export function widthBucketOf(px: number): WidthBucket {
  if (px >= 1680) return '1680-up'
  if (px >= 1280) return '1280-1679'
  if (px >= 769) return '769-1279'
  return 'under-769'
}
