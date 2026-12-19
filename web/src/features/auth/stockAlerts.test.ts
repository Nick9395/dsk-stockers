import { describe, expect, it } from "vitest"
import { pruneDismissedKeys, shouldAskForAlerts } from "./stockAlerts"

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
