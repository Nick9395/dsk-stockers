import { useEffect, useRef, useState } from "react"
import { Link } from "react-router"
import { useQuery } from "@tanstack/react-query"
import { api, type Item } from "../../lib/api"
import { useHeaderSearch, usePageHeader } from "../shell/pageHeader"
import { shortButtonClass } from "../users/actionButtons"
import { itemCardMeta, itemMatchStamps, unitPriceText } from "./itemSearch"
import { displayBarcode } from "../barcode/display"
import { kindLabel } from "./labels"
import { MasterActions } from "./MasterActions"
import { MasterFrame } from "./MasterFrame"

type ItemList = {
  items: Item[]
  limit: number
  active_count: number
}

export function ItemsPage() {
  return (
    <MasterFrame>
      {() => <ItemListView />}
    </MasterFrame>
  )
}

function ItemListView() {
  const items = useQuery({
    queryKey: ["items"],
    queryFn: () => api<ItemList>("/items"),
    retry: false,
  })
  const [opened, setOpened] = useState<Item | null>(null)
  const count = items.data ? `${items.data.active_count} / ${items.data.limit} 件` : null
  const { query } = useHeaderSearch()
  usePageHeader("物品", count, null, "品名など")
  const rows = (items.data?.items ?? []).flatMap((item) => {
    const stamps = itemMatchStamps(item, query)
    return stamps === null ? [] : [{ item, stamps }]
  })

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--wide">
        {items.isPending ? (
          <p className="auth-page__lead">読み込み中</p>
        ) : items.isError || !items.data ? (
          <p className="auth-page__lead">物品を読み込めませんでした。</p>
        ) : (
          <>
            {items.data.items.length === 0 ? (
              <p className="auth-page__lead">物品はまだありません。</p>
            ) : rows.length === 0 ? (
              <p className="auth-page__lead">一致する物品はありません。</p>
            ) : (
              <>
                <ul className="account-list master-cards">
                  {rows.map(({ item, stamps }) => (
                    <li key={item.id}>
                      <button type="button" data-item-id={item.id} onClick={() => setOpened(item)}>
                        <span className="master-card__line">
                          {stamps.map((label) => (
                            <span key={label} className="item-match">
                              {label}
                            </span>
                          ))}
                          <strong>{item.name}</strong>
                        </span>
                        <span className="master-card__meta">{itemCardMeta(item)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                <table className="master-table">
                  <thead>
                    <tr>
                      <th>品名</th>
                      <th>単位</th>
                      <th>管理種別</th>
                      <th>税抜単価</th>
                      <th>税区分</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ item, stamps }) => (
                      <tr
                        key={item.id}
                        tabIndex={0}
                        data-item-id={item.id}
                        onClick={() => setOpened(item)}
                        onKeyDown={(event) => {
                          if (event.target !== event.currentTarget) return
                          if (event.key !== "Enter" && event.key !== " ") return
                          event.preventDefault()
                          setOpened(item)
                        }}
                      >
                        <td>
                          <span className="master-card__line">
                            {stamps.map((label) => (
                              <span key={label} className="item-match">
                                {label}
                              </span>
                            ))}
                            <span className="master-card__name">{item.name}</span>
                          </span>
                        </td>
                        <td>{item.unit}</td>
                        <td>{kindLabel[item.kind]}</td>
                        <td>{unitPriceText(item.unit_price) ?? ""}</td>
                        <td>{item.tax_rate_name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </>
        )}
        <MasterActions createTo="/items/new" createLabel="物品を登録" importTo="/items/import" importLabel="インポート" backTo="/masters" backLabel="もどる" />
      </div>
      {opened ? <ItemDetail item={opened} onClose={() => setOpened(null)} /> : null}
    </div>
  )
}

function detailRows(item: Item) {
  return [
    { label: "品名", value: item.name },
    { label: "管理種別", value: kindLabel[item.kind] },
    { label: "単位", value: item.unit },
    { label: "税区分", value: item.tax_rate_name },
    { label: "税抜単価", value: item.unit_price === null ? "" : String(item.unit_price) },
    { label: "発注点", value: item.reorder_point ?? "" },
    { label: "カテゴリー", value: item.category ?? "" },
    { label: "管理番号", value: item.management_number ?? "" },
    { label: "バーコード", value: displayBarcode(item.barcode) },
    { label: "備考", value: item.note ?? "" },
  ]
}

function ItemDetail({ item, onClose }: { item: Item; onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = previousOverflow
      const candidates = [...document.querySelectorAll<HTMLElement>(`[data-item-id="${item.id}"]`)]
      const visible = candidates.find((element) => element.getClientRects().length > 0) ?? candidates[0]
      visible?.focus()
    }
  }, [item.id, onClose])

  return (
    <div
      className="history-detail"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="history-detail__panel" role="dialog" aria-modal="true" aria-labelledby="item-detail-title">
        <h2 id="item-detail-title" className="history-detail__title">
          物品の詳細
        </h2>
        <dl className="history-detail__list">
          {detailRows(item).map((row) => (
            <div key={row.label}>
              <dt>{row.label}</dt>
              <dd>{row.value}</dd>
            </div>
          ))}
        </dl>
        <div className="-mx-6 mt-6 flex flex-nowrap justify-center gap-3">
          <Link className={shortButtonClass} to={`/items/${item.id}`}>
            編集
          </Link>
          <button ref={closeRef} className={shortButtonClass} type="button" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  )
}
