import { useQuery } from "@tanstack/react-query"
import { useState } from "react"
import { api } from "../../lib/api"
import { formatDisplayDate } from "../../lib/tokyoDate"
import { usePageHeader } from "../shell/pageHeader"
import { defaultStockSort, sortStockRows, stockSortOptions, type StockSort } from "./stockSort"
import "../auth/auth.css"
import "../shell/shell.css"

type StockRow = {
  item_id: number
  storage_location_id: number
  item_name: string
  storage_location_name: string
  unit: string
  quantity: string
  reorder_point: string | null
  last_occurred_on: string | null
}

function quantityText(row: StockRow) {
  return `${row.quantity}${row.unit}`
}

function reorderText(row: StockRow) {
  if (row.reorder_point === null) return "未設定"
  return `${row.reorder_point}${row.unit}`
}

function lastUpdatedText(row: StockRow) {
  if (row.last_occurred_on === null) return ""
  return formatDisplayDate(row.last_occurred_on)
}

function StockSortSelect({
  sort,
  onChange,
}: {
  sort: StockSort
  onChange: (sort: StockSort) => void
}) {
  return (
    <select
      className="box-border h-[var(--field-height-compact)] cursor-pointer border border-heading bg-white px-2 text-base font-normal text-heading"
      aria-label="並べ替え"
      value={sort}
      onChange={(event) => onChange(event.target.value as StockSort)}
    >
      {stockSortOptions.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

export function StocksPage() {
  const stocks = useQuery({
    queryKey: ["stocks"],
    queryFn: () => api<{ stocks: StockRow[] }>("/stocks"),
    retry: false,
  })
  const [sort, setSort] = useState<StockSort>(defaultStockSort)
  const count = stocks.data ? `${stocks.data.stocks.length} 件` : null
  usePageHeader("在庫", count)
  const rows = sortStockRows(stocks.data?.stocks ?? [], sort)

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--wide stock-panel">
        {stocks.isPending ? <p className="auth-page__lead">読み込み中</p> : null}
        {stocks.isError ? <p className="auth-page__lead">在庫を読み込めませんでした。</p> : null}
        {stocks.data && rows.length === 0 ? <p className="auth-page__lead">在庫はまだありません。</p> : null}
        {stocks.data && rows.length > 0 ? (
          <>
            <div className="stock-sort stock-sort--page">
              <StockSortSelect sort={sort} onChange={setSort} />
            </div>
            <ul className="stock-cards">
              {rows.map((row, index) => {
                const continued = index > 0 && rows[index - 1].item_id === row.item_id
                const groupEnd = index === rows.length - 1 || rows[index + 1].item_id !== row.item_id
                return (
                  <li
                    key={`${row.item_id}-${row.storage_location_id}`}
                    className={[continued ? null : "is-group-start", groupEnd ? "is-group-end" : null].filter(Boolean).join(" ") || undefined}
                  >
                    {continued ? null : <p className="stock-card__name">{row.item_name}</p>}
                    <p className="stock-card__row">
                      <span className="stock-card__place">{row.storage_location_name}</span>
                      <span className="stock-card__amount stock-card__amount--qty">残り{quantityText(row)}</span>
                      <span className="stock-card__amount stock-card__amount--point">発注点 {reorderText(row)}</span>
                    </p>
                  </li>
                )
              })}
            </ul>
            <table className="stock-table">
              <thead>
                <tr>
                  <th>
                    <span className="stock-table__name">
                      品名
                      <StockSortSelect sort={sort} onChange={setSort} />
                    </span>
                  </th>
                  <th>保管場所</th>
                  <th>残り</th>
                  <th>発注点</th>
                  <th>最終更新日</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const continued = index > 0 && rows[index - 1].item_id === row.item_id
                  return (
                    <tr key={`${row.item_id}-${row.storage_location_id}`} className={index > 0 && !continued ? "is-group-start" : undefined}>
                      <td>{continued ? "" : row.item_name}</td>
                      <td>{row.storage_location_name}</td>
                      <td>{quantityText(row)}</td>
                      <td>{reorderText(row)}</td>
                      <td>{lastUpdatedText(row)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </>
        ) : null}
      </div>
    </div>
  )
}
