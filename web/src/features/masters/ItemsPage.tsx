import { useQuery } from "@tanstack/react-query"
import { Link } from "react-router"
import { api, type Item } from "../../lib/api"
import { usePageHeader } from "../shell/pageHeader"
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
  const count = items.data ? `${items.data.active_count} / ${items.data.limit} 件` : null
  usePageHeader("物品", count)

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
            ) : (
              <>
                <ul className="account-list master-cards">
                  {items.data.items.map((item) => (
                    <li key={item.id}>
                      <Link to={`/items/${item.id}`}>
                        <strong>{item.name}</strong>
                        <span>
                          {item.unit} / {kindLabel[item.kind]} / {item.tax_rate_name}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
                <table className="master-table">
                  <thead>
                    <tr>
                      <th>名称</th>
                      <th>単位</th>
                      <th>管理種別</th>
                      <th>税区分</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.data.items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          <Link to={`/items/${item.id}`}>{item.name}</Link>
                        </td>
                        <td>{item.unit}</td>
                        <td>{kindLabel[item.kind]}</td>
                        <td>{item.tax_rate_name}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </>
        )}
        <MasterActions createTo="/items/new" createLabel="物品を登録" backTo="/masters" backLabel="もどる" />
      </div>
    </div>
  )
}
