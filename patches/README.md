# Patches

`matrix-js-sdk+43.0.0.patch` adds `CryptoApi.setDeviceBlocked` and
`DeviceVerificationStatus.blocked` (block a device of the user: it gets no
room keys from this browser), applied after `npm install` by `patch-package`.
It is the change of https://github.com/matrix-org/matrix-js-sdk/pull/5613
on the built `lib/` files. Drop the patch once a release of `matrix-js-sdk` with that PR is installed (DECISION.md D87).

`jsdom+26.1.0.patch` makes `getComputedStyle` leave out the CSS rules made for a
class that neither the element nor an ancestor has, before the slow selector
match. The `ByRole` queries of the unit tests spent most of their time there
(DECISION.md D965). The styles found are the same. Rebase it when
`jest-environment-jsdom` brings another jsdom, or drop it if that one is fast.
