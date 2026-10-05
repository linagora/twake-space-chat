// Loaded in every page before the app (e2e.config.ts): keeps the
// Content-Security-Policy violations, which tests/a11y.ts fails on. Only the
// production image sends a CSP; under the dev server the list stays empty.
window.__cspViolations = []
document.addEventListener('securitypolicyviolation', event => {
  window.__cspViolations.push(
    `${event.violatedDirective} blocked ${event.blockedURI || 'inline'}`
  )
})
