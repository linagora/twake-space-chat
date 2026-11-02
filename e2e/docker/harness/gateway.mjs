// What APISIX is to twake-harness, for the e2e stack: `/matrix/…` goes to
// Synapse with the path untouched (its encoded characters too), and nothing else
// exists. The harness sends its own as_token, which APISIX adds in production.
import { createServer, request } from 'node:http'

const PREFIX = '/matrix'
const SYNAPSE = {
  host: process.env.SYNAPSE_HOST ?? 'synapse',
  port: Number(process.env.SYNAPSE_PORT ?? 8008)
}

createServer((incoming, outgoing) => {
  if (!incoming.url.startsWith(`${PREFIX}/`)) {
    outgoing.writeHead(404).end()
    return
  }
  const upstream = request(
    {
      ...SYNAPSE,
      method: incoming.method,
      path: incoming.url.slice(PREFIX.length),
      headers: incoming.headers
    },
    answer => {
      outgoing.writeHead(answer.statusCode, answer.headers)
      answer.pipe(outgoing)
    }
  )
  upstream.on('error', () => outgoing.writeHead(502).end())
  incoming.pipe(upstream)
}).listen(8080)
