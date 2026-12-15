// lottie-web draws on a canvas at import, which jsdom has none: every spec
// that renders an assistant icon gets a player that does nothing. A spec that
// wants its own player mocks the module itself, which wins over this one.
jest.mock('lottie-web/build/player/lottie_light', () => ({
  __esModule: true,
  default: {
    loadAnimation: () => ({
      addEventListener: () => undefined,
      goToAndPlay: () => undefined,
      goToAndStop: () => undefined,
      destroy: () => undefined
    })
  }
}))
