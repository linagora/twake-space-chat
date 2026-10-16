import { quietLogger } from './quietLogger'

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
})
