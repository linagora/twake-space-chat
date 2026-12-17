import { arriving } from './motion'

describe('arriving', () => {
  it('keeps no style once the animation ends', () => {
    const { animation } = arriving('translateY(16px)', 200) as {
      animation: string
    }
    expect(animation).toMatch(/ backwards$/)
  })
})
