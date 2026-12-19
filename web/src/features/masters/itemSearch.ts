import type { Item } from "../../lib/api"
import { kindLabel } from "./labels"

const searchFields = [
  ["category", "カテゴリー"],
  ["management_number", "管理番号"],
  ["barcode", "バーコード"],
  ["note", "備考"],
] as const

function includes(value: string | null, query: string) {
  return value?.toLocaleLowerCase().includes(query) ?? false
}

// 品名が一致した行はスタンプを出さない。表にない項目だけが一致したとき、その項目名を返す。一致しなければ null。
export function itemMatchStamps(item: Item, rawQuery: string) {
  const query = rawQuery.trim().toLocaleLowerCase()
  if (!query) return []
  if (includes(item.name, query)) return []
  const stamps = searchFields.filter(([key]) => includes(item[key], query)).map(([, label]) => label)
  return stamps.length ? stamps : null
}

export function unitPriceText(value: number | null) {
  if (value === null) return null
  return `${value.toLocaleString("ja-JP")}円`
}

export function itemCardMeta(item: Item) {
  const price = unitPriceText(item.unit_price) ?? "-"
  return `${item.unit} / ${kindLabel[item.kind]} / ${price} / ${item.tax_rate_name}`
}
