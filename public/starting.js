// What the tab of Teams says until the bundle draws it (D969). Written for the
// browsers that cannot read the bundle: they are the ones to tell
;(function () {
  function readKept(read) {
    try {
      return read()
    } catch (_error) {
      return undefined
    }
  }

  // The conditions of isTeamsTab (src/app/teamsTab.ts), before the bundle runs
  var path = location.pathname
  var isMarked =
    /[?&]teams(=|&|$)/.test(location.search) ||
    readKept(function () {
      return sessionStorage.getItem('twake-chat.teams-tab')
    })
  if (
    String(window.TEAMS_TAB_ENABLED).trim() !== 'true' ||
    (window.parent === window && !('nativeInterface' in window)) ||
    path.indexOf('/embed/') === 0 ||
    path === '/intents' ||
    !isMarked
  )
    return

  var page = document.getElementById('starting')
  var line = page.querySelector('p')
  var words = JSON.parse(page.getAttribute('data-words'))
  var chosen = readKept(function () {
    return JSON.parse(localStorage.getItem('twake-chat.display')).language
  })
  var ofTeams = readKept(function () {
    return sessionStorage.getItem('twake-chat.teams-language')
  })
  var mode = readKept(function () {
    return localStorage.getItem('mui-mode')
  })
  var lang =
    [
      chosen,
      String(ofTeams || navigator.language)
        .slice(0, 2)
        .toLowerCase()
    ].filter(function (each) {
      return Object.prototype.hasOwnProperty.call(words, each)
    })[0] || 'en'

  document.documentElement.lang = lang
  if (mode === 'light' || mode === 'dark') page.style.colorScheme = mode
  line.style.animationDelay = Math.max(0, 1000 - performance.now()) + 'ms'
  line.textContent = words[lang].loading
  page.hidden = false

  function sayFailed() {
    line.textContent = words[lang].failed
  }
  window.addEventListener(
    'error',
    function (event) {
      if (event.target === window || event.target.tagName === 'SCRIPT')
        sayFailed()
    },
    true
  )
  window.addEventListener('unhandledrejection', sayFailed)
})()
