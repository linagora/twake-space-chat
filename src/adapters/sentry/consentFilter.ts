/**
 * What `beforeSend` of Sentry keeps (D40): the feedback the user sends is
 * their own consent, the errors wait for the analytics consent.
 */
export function createConsentFilter(
  isConsented: () => boolean
): <E extends object>(event: E) => E | null {
  return event =>
    (event as { type?: unknown }).type === 'feedback' || isConsented()
      ? event
      : null
}
