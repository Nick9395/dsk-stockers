self.addEventListener("push", function (event) {
  var payload = {}
  try {
    payload = event.data ? event.data.json() : {}
  } catch (error) {
    payload = {}
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || "通知", {
      body: payload.body || "",
      data: { url: payload.url || "/home" },
    }),
  )
})

self.addEventListener("notificationclick", function (event) {
  event.notification.close()
  var target = new URL(event.notification.data && event.notification.data.url ? event.notification.data.url : "/home", self.location.origin).href
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (windows) {
      var existing = windows.find(function (windowClient) {
        return windowClient.url.startsWith(self.location.origin)
      })
      if (existing && "navigate" in existing) {
        return existing.navigate(target).then(function (windowClient) {
          return windowClient ? windowClient.focus() : self.clients.openWindow(target)
        })
      }
      if (existing) return existing.focus()
      return self.clients.openWindow(target)
    }),
  )
})
