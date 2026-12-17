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
