/**
 * What `beforeSend` of Sentry keeps (D40): the errors wait for the analytics
 * consent. A feedback never goes through it: the SDK only passes events with
 * no `type` to `beforeSend`, and sending the form is the user's consent.
 */
export function createConsentFilter(
  isConsented: () => boolean
): <E extends object>(event: E) => E | null {
  return event => (isConsented() ? event : null)
}
