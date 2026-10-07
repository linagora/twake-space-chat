import { createConsentFilter } from './consentFilter'

describe('createConsentFilter', () => {
  it('drops errors until the user consented, and keeps them after', () => {
    let isConsented = false
    const filter = createConsentFilter(() => isConsented)
    const error = { message: 'boom' }

    expect(filter(error)).toBe(null)
    isConsented = true
    expect(filter(error)).toBe(error)
  })
})
