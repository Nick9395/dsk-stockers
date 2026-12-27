import { describe, expect, it } from "vitest"
import { emptyScanBuffer, flushIdleScan, pushScanKey } from "./scanKeys"

describe("スキャナー入力", () => {
  it("速い連続入力のあと Enter で読み取り完了にする", () => {
    let buffer = emptyScanBuffer()
    let now = 1000
    for (const key of "4901") {
      const next = pushScanKey(buffer, key, now)
      buffer = next.buffer
      now += 10
    }
    const done = pushScanKey(buffer, "Enter", now)
    expect(done.scanned).toBe("4901")
  })

  it("Enter がなくても、速い入力のあと止まれば読み取り完了にする", () => {
    let buffer = emptyScanBuffer()
    let now = 1000
    for (const key of "490123") {
      buffer = pushScanKey(buffer, key, now).buffer
      now += 10
    }
    expect(flushIdleScan(buffer, now + 20).scanned).toBeNull()
    expect(flushIdleScan(buffer, now + 100).scanned).toBe("490123")
  })

  it("遅い手入力はスキャンにしない", () => {
    let buffer = emptyScanBuffer()
    buffer = pushScanKey(buffer, "4", 1000).buffer
    buffer = pushScanKey(buffer, "9", 1200).buffer
    expect(pushScanKey(buffer, "Enter", 1400).scanned).toBeNull()
    expect(flushIdleScan(buffer, 1600).scanned).toBeNull()
  })
})
