import { describe, expect, it } from "vitest"
import { stepDecimal } from "./stepDecimal"

describe("数量の増減", () => {
  it("空欄から1にし、小数は桁を残して1だけ動かす", () => {
    expect(stepDecimal("", 1, false)).toBe("1")
    expect(stepDecimal("", -1, false)).toBeNull()
    expect(stepDecimal("1.5", 1, false)).toBe("2.5")
    expect(stepDecimal("1.5", -1, false)).toBe("0.5")
    expect(stepDecimal(" 1.50 ", 1, false)).toBe("2.50")
  })

  it("0以下と上限の外と、小数第3位を超える入力では動かさない", () => {
    expect(stepDecimal("1", -1, false)).toBeNull()
    expect(stepDecimal("0.5", -1, false)).toBeNull()
    expect(stepDecimal("1.", 1, false)).toBeNull()
    expect(stepDecimal("1.2345", 1, false)).toBeNull()
    expect(stepDecimal("9999999", 1, false)).toBeNull()
    expect(stepDecimal("9999999.999", 1, false)).toBeNull()
    expect(stepDecimal("9999998.5", 1, false)).toBe("9999999.5")
  })

  it("発注点は0まで減らせる", () => {
    expect(stepDecimal("1", -1, true)).toBe("0")
    expect(stepDecimal("0", -1, true)).toBeNull()
    expect(stepDecimal("0.5", -1, true)).toBeNull()
    expect(stepDecimal("", 1, true)).toBe("1")
  })
})
