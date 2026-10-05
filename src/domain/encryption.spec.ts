import { normalizeRecoveryKey } from './encryption'

describe('normalizeRecoveryKey', () => {
  it('removes the spaces and line breaks of a pasted key', () => {
    expect(normalizeRecoveryKey(' EsTc  3jGq\nbn9a ')).toBe('EsTc3jGqbn9a')
  })

  it('is null when the field is empty', () => {
    expect(normalizeRecoveryKey('  \n ')).toBe(null)
  })
})
