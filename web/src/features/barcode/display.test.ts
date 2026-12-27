import { describe, expect, it } from "vitest"
import { displayBarcode } from "./display"

describe("バーコードの表示", () => {
  it("空なら空文字にし、32文字まではそのまま出す", () => {
    expect(displayBarcode(null)).toBe("")
    expect(displayBarcode("")).toBe("")
    expect(displayBarcode("TEBUKURO-L")).toBe("TEBUKURO-L")
    expect(displayBarcode("A".repeat(32))).toBe("A".repeat(32))
  })

  it("33文字以上は先頭32文字と省略記号にする", () => {
    expect(displayBarcode("A".repeat(33))).toBe(`${"A".repeat(32)}...`)
  })
})
