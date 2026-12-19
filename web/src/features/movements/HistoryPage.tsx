import { useCallback, useEffect, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, Navigate, useSearchParams } from "react-router"
import { api, type CurrentUser, type HistoryEntry, type NamedRecord } from "../../lib/api"
import { formatDisplayDate } from "../../lib/tokyoDate"
import { DateField } from "../forms/DateField"
import { ErrorList } from "../auth/LoginPage"
import { reportActionError, useFlash } from "../shell/flash"
import { usePageHeader } from "../shell/pageHeader"
import { canRecordInbound } from "../users/labels"
import { HistoryDetail, formatCardDate, historyKey, kindText, moneyText, quantityText } from "./HistoryDetail"
import { movementKindLabel } from "./labels"
import "../auth/auth.css"
import "../shell/shell.css"

type SortKey = "occurred_on" | "quantity" | "amount" | "balance"

const sortColumns: { key: SortKey; label: string }[] = [
  { key: "occurred_on", label: "日付" },
  { key: "quantity", label: "数量" },
  { key: "amount", label: "金額" },
  { key: "balance", label: "残り" },
]

const recordLinkClass =
  "inline-flex min-h-12 w-40 items-center justify-center border border-heading bg-heading px-4 text-base text-white no-underline hover:border-[#333] hover:bg-[#333] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-[3px] focus-visible:outline-heading"

function emptyHistoryMessage(occurredOn: string, kind: string, departmentId: string, locationId: string) {
  const filtered = [occurredOn, kind, departmentId, locationId].some((value) => value !== "")
  return filtered ? "該当する記録がありません" : "記録がまだありません"
}

function sortMark(active: boolean, direction: "asc" | "desc") {
  if (active && direction === "asc") return "▲"
  return "▼"
}

function sortButtonClass(active: boolean) {
  return active ? "history-sort-button is-sorted" : "history-sort-button"
}

function cardKindText(entry: HistoryEntry) {
  if (entry.entry_type === "deletion" || entry.kind === "deletion") return "削除"
  if (entry.kind === "trouble") return "トラブル"
  return movementKindLabel[entry.kind]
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

function occurredOnFromSearch(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ""
  const [year, month, day] = value.split("-").map(Number)
  const date = new Date(year, month - 1, day)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return ""
  return value
}

function HistoryTable({ role }: { role: CurrentUser["user"]["role"] }) {
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const [sort, setSort] = useState<SortKey>("occurred_on")
  const [direction, setDirection] = useState<"asc" | "desc">("desc")
  const occurredOn = occurredOnFromSearch(searchParams.get("occurred_on"))
  const [kind, setKind] = useState("")
  const [departmentId, setDepartmentId] = useState("")
  const [locationId, setLocationId] = useState("")
  const [errors, setErrors] = useState<string[]>([])
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const { show, dismiss } = useFlash()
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
    queryKey: ["history", sort, direction, occurredOn, kind, departmentId, locationId],
    queryFn: () => {
      const params = new URLSearchParams({ sort, direction })
      if (occurredOn !== "") params.set("occurred_on", occurredOn)
      if (kind !== "") params.set("kind", kind)
      if (departmentId !== "") params.set("department_id", departmentId)
      if (locationId !== "") params.set("storage_location_id", locationId)
      return api<{ entries: HistoryEntry[] }>(`/movements/history?${params.toString()}`)
    },
    retry: false,
  })
  const selected = history.data?.entries.find((entry) => historyKey(entry) === selectedKey) ?? null
  const closeDetail = useCallback(() => setSelectedKey(null), [])

  useEffect(() => {
    if (selectedKey === null || history.data === undefined) return
    if (!history.data.entries.some((entry) => historyKey(entry) === selectedKey)) setSelectedKey(null)
  }, [history.data, selectedKey])

  function changeOccurredOn(value: string) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current)
      if (value === "") next.delete("occurred_on")
      else next.set("occurred_on", value)
      return next
    }, { replace: true })
  }

  function toggleSort(next: SortKey) {
    if (sort === next) {
      setDirection((current) => (current === "asc" ? "desc" : "asc"))
      return
    }
    setSort(next)
    setDirection(next === "occurred_on" ? "desc" : "asc")
  }

  function openEntry(entry: HistoryEntry) {
    setSelectedKey(historyKey(entry))
  }

  function openFromRow(event: MouseEvent<HTMLTableRowElement>, entry: HistoryEntry) {
    const target = event.target
    if (!(target instanceof Element) || target.closest("a, button")) return
    openEntry(entry)
  }

  function openFromKey(event: KeyboardEvent<HTMLTableRowElement>, entry: HistoryEntry) {
    if (event.target !== event.currentTarget) return
    if (event.key !== "Enter" && event.key !== " ") return
    event.preventDefault()
    openEntry(entry)
  }

  async function remove(entry: HistoryEntry) {
    if (!window.confirm("この記録を削除します。")) return
    setErrors([])
    dismiss()
    try {
      await api(`/movements/${entry.id}`, { method: "DELETE" })
      await queryClient.invalidateQueries({ queryKey: ["history"] })
      await queryClient.invalidateQueries({ queryKey: ["movements"] })
      await queryClient.invalidateQueries({ queryKey: ["movement-context"] })
      show("削除しました", "delete")
    } catch (error) {
      reportActionError(error, "記録を削除できませんでした。もう一度お試しください。", setErrors, show, true)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--wide history-panel">
        <ErrorList errors={errors} />
        <div className="history-filters">
          <HistoryFilter name="日付:">
            <DateField allowEmpty value={occurredOn} onChange={changeOccurredOn} />
          </HistoryFilter>
          <HistoryFilter name="種類:">
            <select value={kind} onChange={(event) => setKind(event.target.value)}>
              {kindChoices(canSeeDeletions).map((choice) => (
                <option key={choice.value} value={choice.value}>
                  {choice.label}
                </option>
              ))}
            </select>
          </HistoryFilter>
          <HistoryFilter name="部署:">
            <select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
              <option value="">すべて</option>
              {departments.data?.departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </HistoryFilter>
          <HistoryFilter name="保管場所:">
            <select value={locationId} onChange={(event) => setLocationId(event.target.value)}>
              <option value="">すべて</option>
              {locations.data?.storage_locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </select>
          </HistoryFilter>
        </div>
        {history.isPending ? <p className="auth-page__lead">読み込み中</p> : null}
        {history.isError ? <p className="auth-page__lead">履歴を読み込めませんでした。</p> : null}
        {history.data && history.data.entries.length === 0 ? <p className="auth-page__lead">{emptyHistoryMessage(occurredOn, kind, departmentId, locationId)}</p> : null}
        {history.data && history.data.entries.length > 0 ? (
          <>
            <table className="history-table">
              <colgroup>
                <col className="history-col-date" />
                <col className="history-col-kind" />
                <col className="history-col-item" />
                <col className="history-col-quantity" />
                <col className="history-col-balance" />
                <col className="history-col-location" />
                <col className="history-col-department" />
                <col className="history-col-price" />
                <col className="history-col-amount" />
                <col className="history-col-actions" />
              </colgroup>
              <thead>
                <tr>
                  <SortHeader column={sortColumns[0]} sort={sort} direction={direction} onSort={toggleSort} />
                  <th>種類</th>
                  <th>品名</th>
                  <SortHeader column={sortColumns[1]} sort={sort} direction={direction} onSort={toggleSort} />
                  <SortHeader column={sortColumns[3]} sort={sort} direction={direction} onSort={toggleSort} />
                  <th>保管場所</th>
                  <th>部署</th>
                  <th>単価</th>
                  <SortHeader column={sortColumns[2]} sort={sort} direction={direction} onSort={toggleSort} />
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {history.data.entries.map((entry) => (
                  <tr
                    key={historyKey(entry)}
                    className="history-row"
                    tabIndex={0}
                    data-history-key={historyKey(entry)}
                    onClick={(event) => openFromRow(event, entry)}
                    onKeyDown={(event) => openFromKey(event, entry)}
                  >
                    <td>{formatDisplayDate(entry.occurred_on)}</td>
                    <td>{kindText(entry)}</td>
                    <td>{entry.item_name}</td>
                    <td>{quantityText(entry)}</td>
                    <td>{entry.balance === null ? "" : `${entry.balance}${entry.unit}`}</td>
                    <td>{entry.storage_location_name}</td>
                    <td>{entry.department_name}</td>
                    <td>{moneyText(entry.unit_price)}</td>
                    <td>{moneyText(entry.tax_included_amount)}</td>
                    <td>
                      <HistoryActions entry={entry} onRemove={remove} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="history-cards">
              {history.data.entries.map((entry) => (
                <li key={historyKey(entry)}>
                  <button className="history-card__body" type="button" data-history-key={historyKey(entry)} onClick={() => openEntry(entry)}>
                    <p className="history-card__line">
                      <span className="history-card__date">{formatCardDate(entry.occurred_on)}</span>
                      <span className="history-card__kind">{cardKindText(entry)}</span>
                    </p>
                    <p className="history-card__line">
                      <span className="history-card__item">{entry.item_name}</span>
                      <span className="history-card__quantity">{quantityText(entry)}</span>
                    </p>
                  </button>
                  <HistoryActions entry={entry} onRemove={remove} />
                </li>
              ))}
            </ul>
          </>
        ) : null}
        <p className="mt-4 flex flex-wrap justify-center gap-3">
          <Link className={recordLinkClass} to={canRecordInbound(role) ? "/inbound" : "/outbound"}>
            記録する
          </Link>
          <Link className={recordLinkClass} to="/home">
            ダッシュボード
          </Link>
        </p>
      </div>
      {selected ? <HistoryDetail entry={selected} onClose={closeDetail} /> : null}
    </div>
  )
}

function SortHeader({
  column,
  sort,
  direction,
  onSort,
}: {
  column: (typeof sortColumns)[number]
  sort: SortKey
  direction: "asc" | "desc"
  onSort: (key: SortKey) => void
}) {
  const active = sort === column.key
  return (
    <th aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : "none"}>
      <SortButton label={column.label} active={active} direction={direction} onClick={() => onSort(column.key)} />
    </th>
  )
}

function SortButton({
  label,
  active,
  direction,
  onClick,
}: {
  label: string
  active: boolean
  direction: "asc" | "desc"
  onClick: () => void
}) {
  return (
    <button className={sortButtonClass(active)} type="button" onClick={onClick}>
      {label}
      <span className="history-sort-mark">{sortMark(active, direction)}</span>
    </button>
  )
}

function HistoryActions({ entry, onRemove }: { entry: HistoryEntry; onRemove: (entry: HistoryEntry) => void }) {
  return (
    <div className="history-actions">
      {entry.can_reduce ? (
        <Link className="history-action" to={`/movements/${entry.id}/reduce`}>
          減らす
        </Link>
      ) : null}
      {entry.can_delete ? (
        <button className="history-action" type="button" onClick={() => void onRemove(entry)}>
          削除
        </button>
      ) : null}
      {entry.entry_type === "deletion" && entry.deleted_by_name ? <span className="history-card__actor">{entry.deleted_by_name}</span> : null}
    </div>
  )
}

function HistoryFilter({ name, children }: { name: string; children: ReactNode }) {
  return (
    <label className="history-filter">
      <span className="history-filter__name">{name}</span>
      <span className="history-filter__field">{children}</span>
    </label>
  )
}

function kindChoices(canSeeDeletions: boolean) {
  const choices = [
    { value: "", label: "すべて" },
    { value: "inbound", label: "入庫" },
    { value: "outbound", label: "出庫" },
    { value: "warehouse_return", label: "倉庫へもどす" },
    { value: "stocktake", label: "棚卸し" },
    { value: "trouble", label: "トラブル記録" },
    { value: "stock_reduction", label: "在庫を減らす" },
  ]
  if (canSeeDeletions) choices.push({ value: "deletion", label: "削除ログ" })
  return choices
}
