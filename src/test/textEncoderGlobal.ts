// jsdom has no TextEncoder, which the real react-router reads when loaded:
// import this first, before it
import { TextDecoder, TextEncoder } from 'node:util'

Object.assign(globalThis, { TextDecoder, TextEncoder })
