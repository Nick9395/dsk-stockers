import { afterEach, describe, expect, it, vi } from "vitest"
import { askForAlerts, bindGrantedSubscription, pruneDismissedKeys, shouldAskForAlerts } from "./stockAlerts"

const api = vi.hoisted(() => vi.fn())

vi.mock("../../lib/api", () => ({ api }))

describe("通知の案内", () => {
  it("まだ許可を聞いていないときだけ出す", () => {
    expect(shouldAskForAlerts("default", [], null)).toBe(true)
    expect(shouldAskForAlerts("granted", ["1-2"], null)).toBe(false)
    expect(shouldAskForAlerts("denied", ["1-2"], null)).toBe(false)
    expect(shouldAskForAlerts("unsupported", [], null)).toBe(false)
  })

  it("閉じた不足が残っている間は出さず、別の不足が出たら出す", () => {
    expect(shouldAskForAlerts("default", ["1-2"], ["1-2"])).toBe(false)
    expect(shouldAskForAlerts("default", ["1-2", "3-4"], ["1-2"])).toBe(true)
  })

  it("解消した不足は閉じた記録から外す", () => {
    expect(pruneDismissedKeys(["1-2", "3-4"], ["3-4"])).toEqual(["3-4"])
    expect(pruneDismissedKeys(null, ["3-4"])).toBeNull()
  })
})

describe("通知の購読", () => {
  afterEach(() => {
    api.mockReset()
    vi.unstubAllGlobals()
  })

  function stubPush(permission: NotificationPermission) {
    const subscription = {
      endpoint: "https://push.example/one",
      toJSON: () => ({
        endpoint: "https://push.example/one",
        keys: { p256dh: "p256dh-key", auth: "auth-key" },
      }),
    }
    const pushManager = {
      getSubscription: vi.fn(async () => null),
      subscribe: vi.fn(async () => subscription),
    }
    vi.stubGlobal("Notification", {
      permission,
      requestPermission: vi.fn(async () => permission),
    })
    vi.stubGlobal("PushManager", function PushManager() {})
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { ready: Promise.resolve({ pushManager }) },
    })
    api.mockImplementation(async (path: string, options?: { method?: string }) => {
      if (path === "/push_subscription" && options?.method === "POST") return undefined
      if (path === "/push_subscription") return { public_key: "AQID" }
      throw new Error(path)
    })
    return pushManager
  }

  it("許可済みなら購読情報をサーバーへ送る", async () => {
    const pushManager = stubPush("granted")
    await bindGrantedSubscription()
    expect(pushManager.subscribe).toHaveBeenCalled()
    expect(api).toHaveBeenCalledWith("/push_subscription", {
      method: "POST",
      body: { endpoint: "https://push.example/one", p256dh: "p256dh-key", auth: "auth-key" },
    })
  })

  it("許可を受けたら購読情報をサーバーへ送る", async () => {
    stubPush("granted")
    await expect(askForAlerts()).resolves.toBe("granted")
    expect(api).toHaveBeenCalledWith("/push_subscription", {
      method: "POST",
      body: { endpoint: "https://push.example/one", p256dh: "p256dh-key", auth: "auth-key" },
    })
  })
})

