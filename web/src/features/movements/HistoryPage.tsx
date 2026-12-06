import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, Navigate } from "react-router"
import { ApiError, api, type CurrentUser, type HistoryEntry, type NamedRecord } from "../../lib/api"
import { ErrorList } from "../auth/LoginPage"
import { usePageHeader } from "../shell/pageHeader"
import { canRecordInbound } from "../users/labels"
import "../auth/auth.css"
import "../shell/shell.css"

type SortKey = "occurred_on" | "quantity" | "amount" | "balance"

const kindLabel = {
  inbound: "入庫",
  outbound: "出庫",
  warehouse_return: "倉庫へもどす",
  deletion: "削除",
} as const

function formatDate(value: string) {
  const [year, month, day] = value.split("-")
  return `${year}年${Number(month)}月${Number(day)}日`
}

export function HistoryPage() {
  usePageHeader("履歴")
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<CurrentUser>("/me"),
    retry: false,
  })
  if (me.isPending) {
    return (
      <div className="auth-page">
        <p className="auth-page__lead">読み込み中</p>
      </div>
    )
  }
  if (me.isError || !me.data) return <Navigate to="/login" replace />
  return <HistoryTable role={me.data.user.role} />
}

function HistoryTable({ role }: { role: CurrentUser["user"]["role"] }) {
  const queryClient = useQueryClient()
  const [sort, setSort] = useState<SortKey>("occurred_on")
  const [direction, setDirection] = useState<"asc" | "desc">("desc")
  const [kind, setKind] = useState("")
  const [departmentId, setDepartmentId] = useState("")
  const [locationId, setLocationId] = useState("")
  const [errors, setErrors] = useState<string[]>([])
  const canSeeDeletions = role === "admin" || role === "editor"
  const departments = useQuery({
    queryKey: ["departments"],
    queryFn: () => api<{ departments: NamedRecord[] }>("/departments"),
    retry: false,
  })
  const locations = useQuery({
    queryKey: ["storage-locations"],
    queryFn: () => api<{ storage_locations: NamedRecord[] }>("/storage_locations"),
    retry: false,
  })
  const history = useQuery({
    queryKey: ["history", sort, direction, kind, departmentId, locationId],
    queryFn: () => {
      const params = new URLSearchParams({ sort, direction })
      if (kind !== "") params.set("kind", kind)
      if (departmentId !== "") params.set("department_id", departmentId)
      if (locationId !== "") params.set("storage_location_id", locationId)
      return api<{ entries: HistoryEntry[] }>(`/movements/history?${params.toString()}`)
    },
    retry: false,
  })

  function toggleSort(next: SortKey) {
    if (sort === next) {
      setDirection((current) => (current === "asc" ? "desc" : "asc"))
      return
    }
    setSort(next)
    setDirection(next === "occurred_on" ? "desc" : "asc")
  }

  async function remove(entry: HistoryEntry) {
    if (!window.confirm("この記録を削除します。")) return
    setErrors([])
    try {
      await api(`/movements/${entry.id}`, { method: "DELETE" })
      await queryClient.invalidateQueries({ queryKey: ["history"] })
      await queryClient.invalidateQueries({ queryKey: ["movements"] })
      await queryClient.invalidateQueries({ queryKey: ["movement-context"] })
    } catch (error) {
      setErrors(error instanceof ApiError ? error.errors : ["記録を削除できませんでした。もう一度お試しください。"])
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--wide">
        <p className="auth-page__meta">
          <Link to={canRecordInbound(role) ? "/inbound" : "/outbound"}>記録する</Link>
        </p>
        <ErrorList errors={errors} />
        <div className="history-filters">
          <label>
            種類
            <select value={kind} onChange={(event) => setKind(event.target.value)}>
              <option value="">すべて</option>
              <option value="inbound">入庫</option>
              <option value="outbound">出庫</option>
              <option value="warehouse_return">倉庫へもどす</option>
              {canSeeDeletions ? <option value="deletion">削除ログ</option> : null}
            </select>
          </label>
          <label>
            部署
            <select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
              <option value="">すべて</option>
              {departments.data?.departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            保管場所
            <select value={locationId} onChange={(event) => setLocationId(event.target.value)}>
              <option value="">すべて</option>
              {locations.data?.storage_locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {history.isPending ? <p className="auth-page__lead">読み込み中</p> : null}
        {history.isError ? <p className="auth-page__lead">履歴を読み込めませんでした。</p> : null}
        {history.data && history.data.entries.length === 0 ? <p className="auth-page__lead">記録はまだありません。</p> : null}
        {history.data && history.data.entries.length > 0 ? (
          <>
            <table className="history-table">
              <thead>
                <tr>
                  <th>
                    <button type="button" onClick={() => toggleSort("occurred_on")}>
                      日付▼
                    </button>
                  </th>
                  <th>種類</th>
                  <th>物品</th>
                  <th>
                    <button type="button" onClick={() => toggleSort("quantity")}>
                      数量▼
                    </button>
                  </th>
                  <th>保管場所</th>
                  <th>部署</th>
                  <th>単価</th>
                  <th>
                    <button type="button" onClick={() => toggleSort("amount")}>
                      金額▼
                    </button>
                  </th>
                  <th>
                    <button type="button" onClick={() => toggleSort("balance")}>
                      残り▼
                    </button>
                  </th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {history.data.entries.map((entry) => (
                  <tr key={`${entry.entry_type}-${entry.id}`}>
                    <td>{formatDate(entry.occurred_on)}</td>
                    <td>{entry.entry_type === "deletion" ? "削除" : kindLabel[entry.kind]}</td>
                    <td>{entry.item_name}</td>
                    <td>
                      {entry.quantity}
                      {entry.unit}
                    </td>
                    <td>{entry.storage_location_name}</td>
                    <td>{entry.department_name}</td>
                    <td>{entry.unit_price === null ? "" : `${entry.unit_price.toLocaleString("ja-JP")}円`}</td>
                    <td>{entry.tax_included_amount === null ? "" : `${entry.tax_included_amount.toLocaleString("ja-JP")}円`}</td>
                    <td>{entry.balance === null ? "" : `${entry.balance}${entry.unit}`}</td>
                    <td>
                      {entry.can_delete ? (
                        <button className="auth-form__secondary" type="button" onClick={() => void remove(entry)}>
                          削除
                        </button>
                      ) : null}
                      {entry.entry_type === "deletion" && entry.deleted_by_name ? <span>{entry.deleted_by_name}</span> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="history-cards">
              {history.data.entries.map((entry) => (
                <li key={`${entry.entry_type}-${entry.id}`}>
                  <p>
                    {formatDate(entry.occurred_on)} {entry.entry_type === "deletion" ? "削除" : kindLabel[entry.kind]} {entry.item_name} {entry.quantity}
                    {entry.unit}
                  </p>
                  {entry.can_delete ? (
                    <button className="auth-form__secondary" type="button" onClick={() => void remove(entry)}>
                      削除
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </div>
  )
}
