// react-router ships as ES modules only. The factories of `jest.mock` stay in
// each spec (they are hoisted there); what they serve lives here.
export const routerState = {
  navigations: [] as string[],
  /** What the screen that opened the room left in its navigation (D509). */
  locationState: null as unknown,
  address: '',
  addressWrites: [] as string[],
  /** The path on screen: `/embed/…` inside Twake Space. */
  pathname: '/'
}

export const routerMock = {
  useLocation: () => ({
    pathname: routerState.pathname,
    search: '',
    state: routerState.locationState,
    key: 'k'
  }),
  useNavigate: () => (to: string) => {
    routerState.navigations.push(to)
  },
  useSearchParams: () => [
    new URLSearchParams(routerState.address),
    (
      change:
        ((params: URLSearchParams) => URLSearchParams) | Record<string, string>
    ) => {
      // A whole new address replaces the one read (« Go to a date »)
      if (typeof change !== 'function') {
        routerState.address = new URLSearchParams(change).toString()
      }
      routerState.addressWrites.push(
        (typeof change === 'function'
          ? change(new URLSearchParams(routerState.address))
          : new URLSearchParams(change)
        ).toString()
      )
    }
  ],
  useMatch: () => null,
  useParams: () => ({}),
  useNavigationType: () => 'POP',
  NavigationType: { Replace: 'REPLACE', Pop: 'POP', Push: 'PUSH' }
}

// The keys, with what they are given: two labels never read the same
export const i18nMock = {
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}
