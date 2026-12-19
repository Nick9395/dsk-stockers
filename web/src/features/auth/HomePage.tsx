import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Link, Navigate } from "react-router"
import { usePageHeader } from "../shell/pageHeader"
import { api, type CurrentUser, type HistoryEntry, type MovementKind, type TroubleReason } from "../../lib/api"
import { HistoryDetail } from "../movements/HistoryDetail"
import { movementKindLabel, movementQuantityText, troubleReasonLabel } from "../movements/labels"
import {
  CONTRIBUTION_WEEKDAYS,
  contributionLevel,
  contributionWeeks,
  formatDashboardDate,
  weekMonthLabel,
  type ContributionCell,
} from "./dashboard"
import {
  askForAlerts,
  bindGrantedSubscription,
  dismissAlertPrompt,
  notificationPermission,
  pruneDismissedKeys,
  readDismissedShortageKeys,
  shortageKey,
  shouldAskForAlerts,
  type AlertPermission,
} from "./stockAlerts"
import "../shell/shell.css"

type DashboardLatest = {
  id: number
  kind: MovementKind
  occurred_on: string
  item_name: string
  unit: string
  quantity: string
  balance: string | null
  storage_location_name: string | null
  staff_member_name: string | null
  trouble_reason: TroubleReason | null
}

type Contribution = {
  year: number
  years: number[]
  counts: Record<string, number>
}

type Shortage = {
  item_id: number
  storage_location_id: number
  item_name: string
  storage_location_name: string
  unit: string
  quantity: string
  reorder_point: string
}

type MovementLists = {
  latest: DashboardLatest[]
  shortages: Shortage[]
  contribution: Contribution
}

function cardKind(row: DashboardLatest) {
  if (row.kind === "trouble") return "トラブル"
  return movementKindLabel[row.kind]
}

function dashboardKind(row: DashboardLatest) {
  const name = movementKindLabel[row.kind]
  if (!row.trouble_reason) return name
  return `${name}（${troubleReasonLabel[row.trouble_reason]}）`
}

export function HomePage() {
  const [year, setYear] = useState<number | null>(null)
  const [openedId, setOpenedId] = useState<number | null>(null)
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<CurrentUser>("/me"),
    retry: false,
  })
  usePageHeader("ダッシュボード")
  const movements = useQuery({
    queryKey: ["movements", year],
    queryFn: () => {
      const params = new URLSearchParams()
      if (year !== null) params.set("year", String(year))
      const query = params.toString()
      return api<MovementLists>(`/movements${query === "" ? "" : `?${query}`}`)
    },
    enabled: me.data !== undefined,
    retry: false,
    placeholderData: keepPreviousData,
  })

  if (me.isPending) {
    return (
      <div className="auth-page">
        <p className="auth-page__lead">読み込み中</p>
      </div>
    )
  }

  if (me.isError || !me.data) {
    return <Navigate to="/login" replace />
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--wide dashboard-panel">
        {movements.isPending ? <p className="auth-page__lead">読み込み中</p> : null}
        {movements.isError ? <p className="auth-page__lead">履歴を読み込めませんでした。</p> : null}
        {movements.data ? (
          <>
            <ShortageList rows={movements.data.shortages} />
            <LatestList rows={movements.data.latest} onOpen={setOpenedId} />
            <ContributionCalendar contribution={movements.data.contribution} onSelectYear={setYear} />
            {openedId !== null ? <DashboardDetail id={openedId} onClose={() => setOpenedId(null)} /> : null}
          </>
        ) : null}
      </div>
    </div>
  )
}

function shortageText(row: Shortage) {
  return `${row.item_name}　${row.storage_location_name}　残り${row.quantity}${row.unit}　発注点${row.reorder_point}${row.unit}`
}

function ShortageList({ rows }: { rows: Shortage[] }) {
  const keys = rows.map(shortageKey)
  const keyList = keys.join(",")
  const [permission, setPermission] = useState<AlertPermission>(notificationPermission)
  const [dismissed, setDismissed] = useState(readDismissedShortageKeys)
  const [asking, setAsking] = useState(false)

  useEffect(() => {
    void bindGrantedSubscription()
  }, [])

  useEffect(() => {
    const current = keyList === "" ? [] : keyList.split(",")
    setDismissed((previous) => {
      const pruned = pruneDismissedKeys(previous, current)
      if (sameShortageKeys(previous, pruned)) return previous
      if (pruned) dismissAlertPrompt(pruned)
      return pruned
    })
  }, [keyList])

  function hidePrompt() {
    dismissAlertPrompt(keys)
    setDismissed(keys)
  }

  return (
    <section className="dashboard-shortage">
      <h2 className="dashboard-heading">通知</h2>
      {shouldAskForAlerts(permission, keys, dismissed) ? (
        <p className="dashboard-shortage__ask">
          <button
            type="button"
            className="dashboard-shortage__ask-text"
            disabled={asking}
            onClick={() => {
              setAsking(true)
              void askForAlerts().then((next) => {
                setPermission(next)
                if (next === "default") hidePrompt()
                setAsking(false)
              })
            }}
          >
            発注点を下回ったときに、この端末へ知らせます。
          </button>
          <button type="button" className="dashboard-shortage__ask-close" aria-label="通知の案内を閉じる" onClick={hidePrompt}>
            閉じる
          </button>
        </p>
      ) : null}
      {rows.length === 0 ? (
        <p className="dashboard-shortage__empty">発注点を下回った在庫はありません。</p>
      ) : (
        <ul className="dashboard-shortage__list">
          {rows.map((row) => (
            <li key={shortageKey(row)} className="dashboard-shortage__line">
              {shortageText(row)}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function sameShortageKeys(left: string[] | null, right: string[] | null) {
  if (left === null || right === null) return left === right
  return left.length === right.length && left.every((key, index) => key === right[index])
}

function DashboardDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const detail = useQuery({
    queryKey: ["movement-detail", id],
    queryFn: () => api<{ entry: HistoryEntry }>(`/movements/${id}`),
    retry: false,
  })

  if (detail.data?.entry) return <HistoryDetail entry={detail.data.entry} onClose={onClose} />

  return (
    <div
      className="history-detail"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="history-detail__panel" role="dialog" aria-modal="true" aria-labelledby="dashboard-detail-title">
        <h2 id="dashboard-detail-title" className="history-detail__title">
          記録の詳細
        </h2>
        <p className="auth-page__lead">{detail.isError ? "記録を読み込めませんでした。" : "読み込み中"}</p>
        <button className="history-detail__close" type="button" onClick={onClose}>
          閉じる
        </button>
      </div>
    </div>
  )
}

function openFromRow(event: { target: EventTarget; currentTarget: EventTarget }, row: DashboardLatest, onOpen: (id: number) => void) {
  const target = event.target
  if (!(target instanceof Element) || target.closest("a, button")) return
  onOpen(row.id)
}

function LatestList({ rows, onOpen }: { rows: DashboardLatest[]; onOpen: (id: number) => void }) {
  return (
    <section className="dashboard-latest">
      <h2 className="dashboard-heading">最新情報</h2>
      {rows.length === 0 ? <p className="dashboard-empty auth-page__lead">記録はまだありません。</p> : (
        <ul className="history-cards">
          {rows.map((row) => (
            <li key={row.id}>
              <button className="history-card__body" type="button" data-history-key={`movement-${row.id}`} onClick={() => onOpen(row.id)}>
                <p className="history-card__line">
                  <span className="history-card__date">{formatDashboardDate(row.occurred_on)}</span>
                  <span className="history-card__kind">{cardKind(row)}</span>
                </p>
                <p className="history-card__line">
                  <span className="history-card__item">{row.item_name}</span>
                  <span className="history-card__quantity">{movementQuantityText(row.kind, row.quantity, row.unit)}</span>
                </p>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="dashboard-latest__frame">
        {rows.length === 0 ? <p className="auth-page__lead">記録はまだありません。</p> : null}
        {rows.length > 0 ? (
          <table className="dashboard-table">
            <thead>
              <tr>
                <th>日付</th>
                <th>種類</th>
                <th>品名</th>
                <th>数量</th>
                <th>残り</th>
                <th>保管場所</th>
                <th>職員</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.id}
                  tabIndex={0}
                  data-history-key={`movement-${row.id}`}
                  onClick={(event) => openFromRow(event, row, onOpen)}
                  onKeyDown={(event) => {
                    if (event.target !== event.currentTarget) return
                    if (event.key !== "Enter" && event.key !== " ") return
                    event.preventDefault()
                    onOpen(row.id)
                  }}
                >
                  <td>{formatDashboardDate(row.occurred_on)}</td>
                  <td>{dashboardKind(row)}</td>
                  <td>{row.item_name}</td>
                  <td>{movementQuantityText(row.kind, row.quantity, row.unit)}</td>
                  <td>{row.balance === null ? "" : `${row.balance}${row.unit}`}</td>
                  <td>{row.storage_location_name ?? ""}</td>
                  <td>{row.staff_member_name ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        <p className="dashboard-latest__more">
          <Link to="/history">履歴を見る</Link>
        </p>
      </div>
    </section>
  )
}

function ContributionCalendar({ contribution, onSelectYear }: { contribution: Contribution; onSelectYear: (year: number) => void }) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const weeks = contributionWeeks(contribution.year, contribution.counts)
  useLayoutEffect(() => {
    const scroll = scrollRef.current
    if (!scroll) return
    scroll.scrollLeft = scroll.scrollWidth
  }, [contribution.year])
  return (
    <section className="dashboard-contribute" aria-label={`${contribution.year}年のチーム貢献`}>
      <div className="contribute">
        <div className="contribute__main">
          <h2 className="dashboard-heading">{contribution.year}年のチーム貢献</h2>
          <div className="contribute__frame">
            <div className="contribute__scroll" ref={scrollRef}>
              <div className="contribute__chart">
                <div className="contribute__labels">
                  <span />
                  {CONTRIBUTION_WEEKDAYS.map((label) => (
                    <span key={label} className="contribute__weekday">
                      {label}
                    </span>
                  ))}
                </div>
                {weeks.map((week) => (
                  <div key={week.find((cell) => cell)?.iso ?? "pad"} className="contribute__week">
                    <span className="contribute__month">{weekMonthLabel(week)}</span>
                    {week.map((cell, index) => (
                      <ContributionCell key={cell?.iso ?? `pad-${index}`} cell={cell} />
                    ))}
                  </div>
                ))}
              </div>
            </div>
            <div className="contribute__legend">
              <span>少ない</span>
              {Array.from({ length: 11 }, (_, level) => (
                <span key={level} className={`contribute__cell contribute__cell--${level}`} />
              ))}
              <span>多い</span>
            </div>
          </div>
        </div>
        <div className="contribute__years">
          {contribution.years.map((item) => (
            <button
              key={item}
              type="button"
              className={item === contribution.year ? "contribute__year is-current" : "contribute__year"}
              aria-pressed={item === contribution.year}
              onClick={() => onSelectYear(item)}
            >
              {item}年
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

function ContributionCell({ cell }: { cell: ContributionCell }) {
  if (!cell) return <span className="contribute__cell contribute__cell--pad" aria-hidden="true" />
  const level = contributionLevel(cell.count)
  if (cell.count <= 0) return <span className={`contribute__cell contribute__cell--${level}`} aria-hidden="true" />
  return (
    <Link
      className={`contribute__cell contribute__cell--${level}`}
      to={`/history?occurred_on=${cell.iso}`}
      aria-label={`${formatDashboardDate(cell.iso)} ${cell.count}件`}
    />
  )
}

