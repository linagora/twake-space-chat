/** Chromium reports a violation about 20 ms after the fetch failed. */
const VIOLATION_DELAY_MS = 250

/**
 * Runs a discovery and says `homeserver_blocked` when the content security
 * policy of the page stopped one of its requests: the server may answer,
 * the deployment does not let the page reach it (D210). The browser gives
 * a blocked fetch the error of a network failure; only the violation event
 * tells them apart, and Chromium sends it a moment after the fetch failed.
 */
export async function reportCspBlock<T>(run: () => Promise<T>): Promise<T> {
  const seen = { blocked: false }
  const listen = (event: SecurityPolicyViolationEvent): void => {
    if (event.effectiveDirective === 'connect-src') seen.blocked = true
  }
  document.addEventListener('securitypolicyviolation', listen)
  try {
    return await run()
  } catch (error) {
    const unreached =
      error instanceof Error &&
      ['homeserver_not_found', 'homeserver_invalid'].includes(error.message)
    if (unreached && !seen.blocked) {
      await new Promise(resolve => setTimeout(resolve, VIOLATION_DELAY_MS))
    }
    // ponytail: any connect-src violation while it runs counts, filter by host if the page ever blocks other requests on purpose
    if (unreached && seen.blocked) {
      throw new Error('homeserver_blocked', { cause: error })
    }
    throw error
  } finally {
    document.removeEventListener('securitypolicyviolation', listen)
  }
}
