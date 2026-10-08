# Patches

`matrix-js-sdk+43.0.0.patch` adds `CryptoApi.setDeviceBlocked` and
`DeviceVerificationStatus.blocked` (block a device of the user: it gets no
room keys from this browser), applied after `npm install` by `patch-package`.
It is the change of https://github.com/matrix-org/matrix-js-sdk/pull/5613
on the built `lib/` files. Drop the patch, and `patch-package` if nothing else
uses it, once a release of `matrix-js-sdk` with that PR is installed (DECISION.md D86).
