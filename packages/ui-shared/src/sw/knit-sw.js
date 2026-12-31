/* Knit Web Push Service Worker */
self.addEventListener("push", (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { title: "Notification", body: event.data.text() };
  }
  const title = typeof payload.title === "string" && payload.title ? payload.title : "Knit";
  const options = {
    body: typeof payload.body === "string" ? payload.body : "",
    icon: typeof payload.icon === "string" ? payload.icon : undefined,
    tag: typeof payload.tag === "string" && payload.tag ? payload.tag : undefined,
    data: {
      url: typeof payload.url === "string" ? payload.url : "/",
    },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const rawUrl =
    event.notification.data && typeof event.notification.data.url === "string"
      ? event.notification.data.url
      : "/";
  let targetUrl = new URL("/", self.location.origin);
  try {
    const parsed = new URL(rawUrl, self.location.origin);
    if (parsed.origin === self.location.origin) {
      targetUrl = parsed;
    }
  } catch {
    targetUrl = new URL("/", self.location.origin);
  }
  const resolvedUrl = targetUrl.href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        try {
          const clientUrl = new URL(client.url);
          if (
            "focus" in client &&
            clientUrl.origin === targetUrl.origin &&
            clientUrl.pathname === targetUrl.pathname
          ) {
            if (client.url !== resolvedUrl && "navigate" in client) {
              return client
                .navigate(resolvedUrl)
                .then((navigated) => (navigated ? navigated.focus() : client.focus()))
                .catch(() => client.focus());
            }
            return client.focus();
          }
        } catch {
          // Ignore invalid URLs.
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(resolvedUrl);
      }
      return undefined;
    }),
  );
});
