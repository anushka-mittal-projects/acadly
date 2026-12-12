/* ACADLY service worker: shows reminders granted by the student and focuses
   the app when a notification is clicked. Background delivery depends on the
   browser; periodic sync is used where it is supported. */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || "/dashboard";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.navigate(target).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});

async function checkReminders() {
  try {
    const res = await fetch("/api/notifications", { credentials: "same-origin" });
    if (!res.ok) return;
    const data = await res.json();
    const unread = (data.notifications || []).filter((n) => !n.isRead).slice(0, 3);
    for (const note of unread) {
      await self.registration.showNotification(note.title, {
        body: note.message,
        tag: "acadly-" + note.id,
        data: { url: note.link || "/dashboard" },
        icon: "/icon.svg",
        badge: "/icon.svg",
      });
    }
  } catch {
    /* network unavailable – the next app visit will sync again */
  }
}

self.addEventListener("periodicsync", (event) => {
  if (event.tag === "acadly-reminders") {
    event.waitUntil(checkReminders());
  }
});

self.addEventListener("sync", (event) => {
  if (event.tag === "acadly-reminders") {
    event.waitUntil(checkReminders());
  }
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type === "show-notification" && data.title) {
    event.waitUntil(
      self.registration.showNotification(data.title, {
        body: data.body || "",
        tag: data.tag || "acadly-message",
        data: { url: data.url || "/dashboard" },
        icon: "/icon.svg",
      }),
    );
  }
});
