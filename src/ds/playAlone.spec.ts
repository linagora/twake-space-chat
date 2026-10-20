/** @jest-environment jsdom */
import { playAlone } from './playAlone'

const makeAudio = (): {
  element: HTMLAudioElement
  play: jest.SpyInstance
  pause: jest.SpyInstance
} => {
  const element = new Audio()
  return {
    element,
    play: jest.spyOn(element, 'play').mockResolvedValue(),
    pause: jest.spyOn(element, 'pause').mockImplementation(() => undefined)
  }
}

describe('playAlone', () => {
  it('pauses the sound playing before', () => {
    const first = makeAudio()
    const second = makeAudio()

    playAlone(first.element)
    playAlone(second.element)

    expect(second.play).toHaveBeenCalled()
    expect(first.pause).toHaveBeenCalled()
    expect(second.pause).not.toHaveBeenCalled()
  })
})
