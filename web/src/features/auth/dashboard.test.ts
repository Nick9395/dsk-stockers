import { describe, expect, it } from "vitest"
import { contributionLevel, contributionWeeks, formatDashboardDate, weekMonthLabel } from "./dashboard"

describe("ダッシュボードの日付と貢献", () => {
  it("曜日を括弧で付ける", () => {
    expect(formatDashboardDate("2026-12-12")).toBe("2026/12/12(土)")
    expect(formatDashboardDate("2026-01-01")).toBe("2026/1/1(木)")
  })

  it("件数を10段階にする", () => {
    expect(contributionLevel(0)).toBe(0)
    expect(contributionLevel(1)).toBe(1)
    expect(contributionLevel(9)).toBe(9)
    expect(contributionLevel(10)).toBe(10)
    expect(contributionLevel(11)).toBe(10)
  })

  it("週の始まりを月曜にし、年の外は空にする", () => {
    const weeks = contributionWeeks(2026, { "2026-01-01": 2, "2026-08-20": 12 })
    expect(weeks).toHaveLength(53)
    expect(weeks[0].slice(0, 4)).toEqual([null, null, null, { iso: "2026-01-01", count: 2 }])
    expect(weekMonthLabel(weeks[0])).toBe("1月")
    const august = weeks.flat().find((cell) => cell?.iso === "2026-08-20")
    expect(august).toEqual({ iso: "2026-08-20", count: 12 })
    expect(weeks.at(-1)?.[3]).toEqual({ iso: "2026-12-31", count: 0 })
    expect(weeks.at(-1)?.[4]).toBeNull()
  })
})
