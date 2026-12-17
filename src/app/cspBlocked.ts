const VIOLATION_DELAY_MS = 250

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
    if (unreached && seen.blocked) {
      throw new Error('homeserver_blocked', { cause: error })
    }
    throw error
  } finally {
    document.removeEventListener('securitypolicyviolation', listen)
  }
}
