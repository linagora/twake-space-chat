/** @jest-environment jsdom */
import { reportCspBlock } from './cspBlocked'

function violate(directive: string): void {
  document.dispatchEvent(
    Object.assign(new Event('securitypolicyviolation'), {
      effectiveDirective: directive
    })
  )
}

describe('reportCspBlock', () => {
  it('says the server is blocked when the policy stopped a request', async () => {
    await expect(
      reportCspBlock(() => {
        violate('connect-src')
        return Promise.reject(new Error('homeserver_not_found'))
      })
    ).rejects.toThrow('homeserver_blocked')
  })

  it('waits for a violation reported after the failure', async () => {
    await expect(
      reportCspBlock(() => {
        setTimeout(() => {
          violate('connect-src')
        }, 20)
        return Promise.reject(new Error('homeserver_not_found'))
      })
    ).rejects.toThrow('homeserver_blocked')
  })

  it('keeps the error without a violation of connect-src', async () => {
    await expect(
      reportCspBlock(() => {
        violate('img-src')
        return Promise.reject(new Error('homeserver_not_found'))
      })
    ).rejects.toThrow('homeserver_not_found')
  })

  it('stops listening once done', async () => {
    await reportCspBlock(() => Promise.resolve(null))
    violate('connect-src')
    await expect(
      reportCspBlock(() => Promise.reject(new Error('homeserver_not_found')))
    ).rejects.toThrow('homeserver_not_found')
  })
})
