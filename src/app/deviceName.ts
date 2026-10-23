/** First match wins: Edge and Opera also say Chrome, Chrome also says Safari. */
const BROWSERS: [RegExp, string][] = [
  [/Edg\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari']
]
/** iPhone and Android before macOS and Linux, which they also name. */
const SYSTEMS: [RegExp, string][] = [
  [/iPhone|iPad/, 'iOS'],
  [/Android/, 'Android'],
  [/Mac OS X/, 'macOS'],
  [/Windows/, 'Windows'],
  [/CrOS/, 'ChromeOS'],
  [/Linux/, 'Linux']
]

const find = (list: [RegExp, string][], userAgent: string): string | null =>
  list.find(([pattern]) => pattern.test(userAgent))?.[1] ?? null

/**
 * The name the homeserver gives a new device, read in the list of devices:
 * « Twake Chat (Chrome on macOS) », never its raw id.
 */
export function deviceDisplayName(userAgent: string): string {
  const where = [find(BROWSERS, userAgent), find(SYSTEMS, userAgent)]
    .filter(part => part !== null)
    .join(' on ')
  return `Twake Chat (${where || 'web'})`
}
