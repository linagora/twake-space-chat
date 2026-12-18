const channel = new BroadcastChannel('twake-chat:embed-sso')
channel.postMessage(window.location.href)
channel.close()
window.close()
