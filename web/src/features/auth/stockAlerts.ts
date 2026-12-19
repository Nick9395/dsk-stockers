import { api } from "../../lib/api"

const DISMISS_KEY = "dsk-stockers.alert-prompt"

export type AlertPermission = NotificationPermission | "unsupported"

export function notificationPermission(): AlertPermission {
  if (typeof Notification === "undefined") return "unsupported"
  return Notification.permission
}

export function readDismissedShortageKeys(): string[] | null {
  const raw = localStorage.getItem(DISMISS_KEY)
  if (raw === null) return null
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.filter((key): key is string => typeof key === "string")
  } catch {
    return []
  }
}

export function dismissAlertPrompt(keys: string[]) {
  localStorage.setItem(DISMISS_KEY, JSON.stringify(keys))
}

export function shouldAskForAlerts(permission: AlertPermission, shortageKeys: string[], dismissed: string[] | null) {
  if (permission !== "default") return false
  if (dismissed === null) return true
  return shortageKeys.some((key) => !dismissed.includes(key))
}

export function pruneDismissedKeys(dismissed: string[] | null, shortageKeys: string[]) {
  if (dismissed === null) return null
  return dismissed.filter((key) => shortageKeys.includes(key))
}

export function shortageKey(row: { item_id: number; storage_location_id: number }) {
  return `${row.item_id}-${row.storage_location_id}`
}

function urlBase64ToUint8Array(value: string) {
  const padded = value + "=".repeat((4 - (value.length % 4)) % 4)
  const base64 = padded.replace(/-/g, "+").replace(/_/g, "/")
  const raw = atob(base64)
  return Uint8Array.from(raw, (char) => char.charCodeAt(0))
}

export async function bindGrantedSubscription() {
  if (notificationPermission() !== "granted") return
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return

  try {
    const registration = await navigator.serviceWorker.ready
    const key = await api<{ public_key: string | null }>("/push_subscription")
    if (!key.public_key) return

    let subscription = await registration.pushManager.getSubscription()
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(key.public_key),
      })
    }
    const json = subscription.toJSON()
    if (!json.endpoint || !json.keys?.p256dh || !json.keys.auth) return
    await api("/push_subscription", {
      method: "POST",
      body: { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth },
    })
  } catch {
    // 購読できない端末でも、ダッシュボードはそのまま使う。次回の表示でやり直す。
  }
}

export async function askForAlerts(): Promise<AlertPermission> {
  if (typeof Notification === "undefined") return "unsupported"
  const permission = await Notification.requestPermission()
  if (permission === "granted") await bindGrantedSubscription()
  return permission
}
