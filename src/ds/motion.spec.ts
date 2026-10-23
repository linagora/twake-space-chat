import { arriving } from './motion'

describe('arriving', () => {
  // A transform kept after the animation would trap every fixed element
  // inside (a video enlarged in a thread window)
  it('keeps no style once the animation ends', () => {
    const { animation } = arriving('translateY(16px)', 200) as {
      animation: string
    }
    expect(animation).toMatch(/ backwards$/)
  })
})
