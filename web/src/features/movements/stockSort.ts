export type StockSort = "name_asc" | "name_desc" | "updated_asc" | "updated_desc"

export type StockSortRow = {
  item_id: number
  last_occurred_on: string | null
}

export const stockSortOptions: { value: StockSort; label: string }[] = [
  { value: "name_asc", label: "昇順" },
  { value: "name_desc", label: "降順" },
  { value: "updated_asc", label: "古い順" },
  { value: "updated_desc", label: "新しい順" },
]

export const defaultStockSort: StockSort = "updated_desc"

// API は品名順で、同じ物品の行が続いている。
function itemGroups<T extends StockSortRow>(rows: T[]) {
  const groups: T[][] = []
  for (const row of rows) {
    const last = groups[groups.length - 1]
    if (last && last[0].item_id === row.item_id) last.push(row)
    else groups.push([row])
  }
  return groups
}

function itemUpdatedOn(group: StockSortRow[]) {
  let latest: string | null = null
  for (const row of group) {
    if (row.last_occurred_on && (latest === null || row.last_occurred_on > latest)) {
      latest = row.last_occurred_on
    }
  }
  return latest
}

function compareUpdated(sort: StockSort, leftOn: string | null, rightOn: string | null, leftIndex: number, rightIndex: number) {
  if (leftOn === null && rightOn === null) return leftIndex - rightIndex
  if (sort === "updated_desc") {
    if (leftOn === null) return 1
    if (rightOn === null) return -1
    if (leftOn !== rightOn) return leftOn < rightOn ? 1 : -1
    return leftIndex - rightIndex
  }
  if (leftOn === null) return -1
  if (rightOn === null) return 1
  if (leftOn !== rightOn) return leftOn < rightOn ? -1 : 1
  return leftIndex - rightIndex
}

// 物品は離さず、中の保管場所は API の場所名順のまま並べる。
export function sortStockRows<T extends StockSortRow>(rows: T[], sort: StockSort) {
  const groups = itemGroups(rows).map((group, index) => ({
    group,
    index,
    updatedOn: itemUpdatedOn(group),
  }))
  groups.sort((left, right) => {
    if (sort === "name_asc") return left.index - right.index
    if (sort === "name_desc") return right.index - left.index
    return compareUpdated(sort, left.updatedOn, right.updatedOn, left.index, right.index)
  })
  return groups.flatMap((entry) => entry.group)
}
