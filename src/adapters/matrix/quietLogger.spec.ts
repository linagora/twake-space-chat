import { quietLogger, setSdkErrorSink } from './quietLogger'

describe('quietLogger', () => {
  it('keeps warnings and errors, drops the rest, children included', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    const error = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined)
    const debug = jest
      .spyOn(console, 'debug')
      .mockImplementation(() => undefined)
    const child = quietLogger.getChild('crypto')

    child.debug('!room:hs')
    child.info('x')
    child.warn('w')
    child.error('e')

    expect(debug).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith('w')
    expect(error).toHaveBeenCalledWith('e')
    jest.restoreAllMocks()
  })

  describe('reports to the diagnostics sink (issue #1101)', () => {
    afterEach(() => {
      setSdkErrorSink(() => undefined)
      jest.restoreAllMocks()
    })

    it('does not report the harmless "unknown room" log of the SDK, but still logs it', () => {
      const error = jest
        .spyOn(console, 'error')
        .mockImplementation(() => undefined)
      const sink = jest.fn()
      setSdkErrorSink(sink)

      quietLogger.error('Got room state event for unknown room !x:y')

      expect(sink).not.toHaveBeenCalled()
      expect(error).toHaveBeenCalledWith(
        'Got room state event for unknown room !x:y'
      )
    })

    it('still reports any other error of the SDK', () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined)
      const sink = jest.fn()
      setSdkErrorSink(sink)

      quietLogger.error('Failed to decrypt event')

      expect(sink).toHaveBeenCalledWith('Failed to decrypt event')
    })
  })
})
