import { describe, expect, it } from "vitest"
import type { Item } from "../../lib/api"
import { itemCardMeta, itemMatchStamps, unitPriceText } from "./itemSearch"

function item(overrides: Partial<Item> = {}): Item {
  return {
    id: 1,
    name: "手袋",
    kind: "consumable",
    unit: "箱",
    tax_rate_name_id: 1,
    tax_rate_name: "標準",
    unit_price: 1200,
    reorder_point: null,
    category: null,
    management_number: null,
    barcode: null,
    note: null,
    ...overrides,
  }
}

describe("物品の絞り込み", () => {
  it("品名の部分一致はスタンプを出さない", () => {
    expect(itemMatchStamps(item(), "手")).toEqual([])
  })

  it("表にない項目だけが一致したとき、その項目名を返す", () => {
    const matched = item({ name: "電池", note: "予備の手袋", barcode: "TEBUKURO" })
    expect(itemMatchStamps(matched, "手袋")).toEqual(["備考"])
    expect(itemMatchStamps(matched, "teb")).toEqual(["バーコード"])
  })

  it("品名も備考も一致するときはスタンプを出さない", () => {
    expect(itemMatchStamps(item({ note: "手袋" }), "手袋")).toEqual([])
  })

  it("一致しなければ null", () => {
    expect(itemMatchStamps(item(), "電池")).toBeNull()
    expect(itemMatchStamps(item({ unit: "電池" }), "電池")).toBeNull()
  })

  it("空の検索はすべて残す", () => {
    expect(itemMatchStamps(item(), "  ")).toEqual([])
  })

  it("税抜単価は桁区切りにし、スマホの空欄はハイフンにする", () => {
    expect(unitPriceText(1200)).toBe("1,200円")
    expect(unitPriceText(null)).toBeNull()
    expect(itemCardMeta(item())).toBe("箱 / 消耗品 / 1,200円 / 標準")
    expect(itemCardMeta(item({ unit_price: null, kind: "loan", unit: "個", tax_rate_name: "軽減" }))).toBe(
      "個 / 貸出品 / - / 軽減",
    )
  })
})
