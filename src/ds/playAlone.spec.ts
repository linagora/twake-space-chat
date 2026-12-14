/** @jest-environment jsdom */
// Sentry 407: a browser that cannot play a sound rejects play() with a
// NotSupportedError, which nobody caught. The caller is told instead; a play
// interrupted by a pause (AbortError) is no failure to tell.
import { playAlone } from './playAlone'

const rejecting = (name: string): HTMLAudioElement => {
  const element = new Audio()
  jest
    .spyOn(element, 'play')
    .mockRejectedValue(new DOMException('cannot play', name))
  return element
}
const flush = async (): Promise<void> => {
  await new Promise(resolve => setTimeout(resolve, 0))
}

describe('playAlone', () => {
  it('tells the caller when the browser cannot play the sound', async () => {
    const onFailed = jest.fn()

    playAlone(rejecting('NotSupportedError'), onFailed)
    await flush()

    expect(onFailed).toHaveBeenCalledTimes(1)
  })

  it('stays silent when the play was interrupted by a pause', async () => {
    const onFailed = jest.fn()

    playAlone(rejecting('AbortError'), onFailed)
    await flush()

    expect(onFailed).not.toHaveBeenCalled()
  })

  it('stays silent when the sound plays', async () => {
    const element = new Audio()
    jest.spyOn(element, 'play').mockResolvedValue(undefined)
    const onFailed = jest.fn()

    playAlone(element, onFailed)
    await flush()

    expect(onFailed).not.toHaveBeenCalled()
  })
})
