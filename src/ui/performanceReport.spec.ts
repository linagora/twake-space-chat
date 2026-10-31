import { isSampled, metricValue } from './performanceReport'

describe('performance report helpers', () => {
  it('sends the layout shift score times 1000 and times rounded', () => {
    expect(metricValue('CLS', 0.1234)).toBe(123)
    expect(metricValue('LCP', 1234.6)).toBe(1235)
  })

  it('samples one in `rate`', () => {
    expect(isSampled(10, () => 0.05)).toBe(true)
    expect(isSampled(10, () => 0.5)).toBe(false)
    expect(isSampled(1, () => 0.99)).toBe(true)
  })
})
