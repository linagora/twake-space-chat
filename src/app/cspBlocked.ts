/**
 * Runs a discovery and says `homeserver_blocked` when the content security
 * policy of the page stopped one of its requests: the server may answer,
 * the deployment does not let the page reach it (D210). The browser gives
 * a blocked fetch the error of a network failure; only the violation event
 * tells them apart.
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
    // ponytail: any connect-src violation while it runs counts, filter by host if the page ever blocks other requests on purpose
    if (
      seen.blocked &&
      error instanceof Error &&
      ['homeserver_not_found', 'homeserver_invalid'].includes(error.message)
    ) {
      throw new Error('homeserver_blocked', { cause: error })
    }
    throw error
  } finally {
    document.removeEventListener('securitypolicyviolation', listen)
  }
}
