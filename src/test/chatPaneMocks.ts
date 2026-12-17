export const routerState = {
  navigations: [] as string[],
  locationState: null as unknown,
  address: '',
  addressWrites: [] as string[],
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

export const i18nMock = {
  useI18n: () => ({
    t: (key: string, params?: object) =>
      params ? `${key} ${JSON.stringify(params)}` : key,
    lang: 'en'
  })
}
