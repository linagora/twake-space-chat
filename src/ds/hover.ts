// Local design system: where a hover style may apply (Emil skills audit,
// mobile-native §1, D634). A touch screen has no hover, so the browser fakes
// one: the first tap applies `:hover` and leaves it until the next tap
// elsewhere. `pointer: fine` also rules out the styluses and the Android
// phones that claim a hover. Two uses:
// - what a hover reveals or tints: `{ [CAN_HOVER]: { '&:hover …': … } }`,
//   and under `CANNOT_HOVER` what it reveals is shown at once;
// - the hover colour of a MUI button whose own hover would win once ours is
//   off (it turns transparent on touch): `'&:hover': { backgroundColor: x,
//   [CANNOT_HOVER]: { backgroundColor: <the colour at rest> } }`, the way MUI
//   resets its own.

/** A mouse or a trackpad. */
export const CAN_HOVER = '@media (hover: hover) and (pointer: fine)'

/** Everything else (a finger, a stylus): no hover to rely on. */
export const CANNOT_HOVER =
  '@media not all and (hover: hover) and (pointer: fine)'
