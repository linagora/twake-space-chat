import { localEcho, sameJson } from './localEcho'

describe('localEcho', () => {
  it('shows the synced value when nothing was chosen here', () => {
    expect(localEcho(undefined, 'a')).toEqual({ value: 'a', isEchoed: false })
  })

  it('shows the value chosen here until the sync brings it back', () => {
    expect(localEcho('b', 'a')).toEqual({ value: 'b', isEchoed: false })
    expect(localEcho('b', 'b')).toEqual({ value: 'b', isEchoed: true })
  })

  it('keeps a chosen null (no tag) apart from nothing chosen', () => {
    expect(localEcho<string | null>(null, 'x')).toEqual({
      value: null,
      isEchoed: false
    })
  })

  it('compares with the function it is given', () => {
    expect(localEcho([1], [1], sameJson).isEchoed).toBe(true)
    expect(localEcho([1], [2], sameJson).isEchoed).toBe(false)
  })
})
