// Opens the connections to the homeserver and the SSO while the bundle
// downloads (docs/performance.md). Runs after /.env.js, which names them; an
// external file, as the CSP allows no inline script. The origins are the
// ones of the runtime configuration only: ToM is known from the well-known,
// after the homeserver answered.
;(function () {
  var names = [
    window.HOMESERVER_ORIGIN || window.HOMESERVER_URL,
    window.SSO_URL
  ]
  var seen = {}
  names.forEach(function (value) {
    var origin
    try {
      var url = new URL(value)
      if (!/^https?:$/.test(url.protocol)) return
      origin = url.origin
    } catch (_error) {
      return
    }
    if (seen[origin]) return
    seen[origin] = true
    // dns-prefetch for the browsers that do not preconnect
    ;['preconnect', 'dns-prefetch'].forEach(function (rel) {
      var link = document.createElement('link')
      link.rel = rel
      link.href = origin
      link.crossOrigin = 'anonymous'
      document.head.appendChild(link)
    })
  })
})()
