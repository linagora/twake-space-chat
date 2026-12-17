export type WidthBucket = 'under-769' | '769-1279' | '1280-1679' | '1680-up'

export function widthBucketOf(px: number): WidthBucket {
  if (px >= 1680) return '1680-up'
  if (px >= 1280) return '1280-1679'
  if (px >= 769) return '769-1279'
  return 'under-769'
}
