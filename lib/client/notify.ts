"use client";

export function browserSupport(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function permissionState(): NotificationPermission | "unsupported" {
  if (!browserSupport()) return "unsupported";
  return Notification.permission;
}

export async function requestBrowserPermission(): Promise<NotificationPermission | "unsupported"> {
  if (!browserSupport()) return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.register("/sw.js");
  } catch {
    return null;
  }
}

/**
 * Shows a notification through the service worker when possible so it also
 * appears outside the focused tab. Falls back to the Notification constructor.
 * Nothing is shown unless the student granted permission.
 */
export async function showBrowserNotification(
  title: string,
  body: string,
  url?: string,
): Promise<boolean> {
  if (!browserSupport() || Notification.permission !== "granted") return false;
  const options: NotificationOptions = {
    body,
    tag: `acadly-${url ?? title}`,
    data: { url: url ?? "/dashboard" },
    icon: "/icon.svg",
  };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg?.showNotification) {
      await reg.showNotification(title, options);
      return true;
    }
  } catch {
    // fall through to the basic API
  }
  try {
    new Notification(title, options);
    return true;
  } catch {
    return false;
  }
}
