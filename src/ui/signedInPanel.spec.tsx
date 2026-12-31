/** @jest-environment jsdom */
import { render, screen } from '@testing-library/react'
import { type ComponentProps } from 'react'

import { type SignedIn as SignedInType } from './SignedIn'
import { preloadSignedIn, SignedIn } from './signedInPanel'

jest.mock('./useI18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
jest.mock('@/ds/SplashLoader/SplashLoader', () => ({
  SplashLoader: () => <p>splash</p>
}))
jest.mock('./SignedIn', () => ({ SignedIn: () => <p>the rooms</p> }))

const PROPS = {} as ComponentProps<typeof SignedInType>

describe('the screens of a signed-in account', () => {
  it('keep the splash until they are there', async () => {
    render(<SignedIn {...PROPS} />)

    expect(screen.getByText('splash')).toBeTruthy()
    expect(await screen.findByText('the rooms')).toBeTruthy()
  })

  it('show at once when they were asked for while the session started', async () => {
    preloadSignedIn()
    await new Promise(resolve => setTimeout(resolve, 0))

    render(<SignedIn {...PROPS} />)

    expect(screen.getByText('the rooms')).toBeTruthy()
    expect(screen.queryByText('splash')).toBe(null)
  })
})
