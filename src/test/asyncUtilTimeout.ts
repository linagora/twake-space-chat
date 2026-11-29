import { configure } from '@testing-library/dom'

// findBy* and waitFor give up after 1 s by default. A whole screen waits on
// queries that chain (the room list, then a query per room): alone it takes
// 0.1 s, on a CI runner starved by the full parallel run more than 1 s, and
// the spec failed on a screen that was right (groupInSpace, schedule, CI of
// v0.23.0 / v0.23.1). Half of `testTimeout`, so the error still shows the DOM.
configure({ asyncUtilTimeout: 10_000 })
