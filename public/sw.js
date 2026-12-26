// Só recebe os avisos de conta. Não guarda nada em cache: o app sempre vem da rede.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let notice = {};
  try {
    notice = event.data ? event.data.json() : {};
  } catch {
    // Sem conteúdo legível ainda é preciso mostrar algo, senão o navegador revoga a permissão.
  }
  event.waitUntil(
    self.registration.showNotification(notice.title || "Você tem contas hoje", {
      body: notice.body || "",
      icon: "/icon-192.png",
      badge: "/badge-96.png",
      tag: "contas",
      renotify: true,
      data: { url: notice.url || "/new/planejar" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/new", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((w) => new URL(w.url).pathname.startsWith("/new"));
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      return open.navigate(url).catch(() => self.clients.openWindow(url));
    })(),
  );
});
