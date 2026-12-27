import { describe, expect, it } from "vitest"
import { sortStockRows, type StockSortRow } from "./stockSort"

function row(itemId: number, location: string, lastOccurredOn: string | null): StockSortRow & { location: string } {
  return { item_id: itemId, last_occurred_on: lastOccurredOn, location }
}

const rows = [
  row(1, "北倉庫", "2026-12-10"),
  row(1, "南倉庫", "2026-12-20"),
  row(2, "北倉庫", "2026-12-20"),
  row(2, "南倉庫", null),
  row(3, "北倉庫", null),
  row(3, "南倉庫", null),
  row(4, "北倉庫", "2026-12-01"),
]

function names(sorted: ReturnType<typeof row>[]) {
  return sorted.map((entry) => `${entry.item_id}:${entry.location}`)
}

describe("在庫の並べ替え", () => {
  it("昇順は品名順のまま、同じ物品の保管場所を離さない", () => {
    expect(names(sortStockRows(rows, "name_asc"))).toEqual([
      "1:北倉庫",
      "1:南倉庫",
      "2:北倉庫",
      "2:南倉庫",
      "3:北倉庫",
      "3:南倉庫",
      "4:北倉庫",
    ])
  })

  it("降順は物品だけ逆順にし、保管場所の順は変えない", () => {
    expect(names(sortStockRows(rows, "name_desc"))).toEqual([
      "4:北倉庫",
      "3:北倉庫",
      "3:南倉庫",
      "2:北倉庫",
      "2:南倉庫",
      "1:北倉庫",
      "1:南倉庫",
    ])
  })

  it("新しい順は物品のいちばん新しい更新日で並べ、記録のない物品は後ろにする", () => {
    expect(names(sortStockRows(rows, "updated_desc"))).toEqual([
      "1:北倉庫",
      "1:南倉庫",
      "2:北倉庫",
      "2:南倉庫",
      "4:北倉庫",
      "3:北倉庫",
      "3:南倉庫",
    ])
  })

  it("古い順は記録のない物品を前にし、同じ更新日は品名順にする", () => {
    expect(names(sortStockRows(rows, "updated_asc"))).toEqual([
      "3:北倉庫",
      "3:南倉庫",
      "4:北倉庫",
      "1:北倉庫",
      "1:南倉庫",
      "2:北倉庫",
      "2:南倉庫",
    ])
  })
})
