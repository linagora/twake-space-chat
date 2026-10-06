/**
 * A path of this app to go back to after the SSO, or `/`. A path starting
 * with `//` is another origin for the browser: replaceState throws on it,
 * which left the sign-in on « Connecting… » for good (an address typed as
 * `host//rooms/...`), and it must never send the user elsewhere.
 */
export function toLocalPath(path: string | null): string {
  return path?.startsWith('/') && !path.startsWith('//') ? path : '/'
}
