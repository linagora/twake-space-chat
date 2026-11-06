/**
 * Asked on window when the tab has a reason to believe it runs an older build
 * than the served one (a lazy chunk that does not load): the dialog of a new
 * version checks at once (DECISION.md Dxxx).
 */
export const CHECK_VERSION_EVENT = 'twake-chat:check-version'

/**
 * The id of the build the server serves now, read in `/version.json`
 * (written by `rsbuild.config.ts`). Null when it cannot tell: an error, the
 * network, or a page that is not that JSON (the dev server answers
 * index.html for any path).
 */
export async function fetchServedBuild(
  fetchFn: typeof fetch = fetch
): Promise<string | null> {
  try {
    const response = await fetchFn('/version.json', { cache: 'no-store' })
    if (!response.ok) return null
    const body: unknown = await response.json()
    const build = (body as { build?: unknown } | null)?.build
    return typeof build === 'string' && build !== '' ? build : null
    // eslint-disable-next-line no-restricted-syntax -- expected: offline or an error page only means no new build is known
  } catch {
    return null
  }
}

/** True when the server serves a build other than the one running here. */
export function isNewBuild(running: string, served: string | null): boolean {
  return served !== null && served !== '' && served !== running
}
