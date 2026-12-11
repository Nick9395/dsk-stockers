import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { useLayoutEffect, useRef, useState } from "react"
import { Link, Navigate } from "react-router"
import { usePageHeader } from "../shell/pageHeader"
import { api, type CurrentUser, type MovementKind, type TroubleReason } from "../../lib/api"
import { movementKindLabel, troubleReasonLabel } from "../movements/labels"
import {
  CONTRIBUTION_WEEKDAYS,
  contributionLevel,
  contributionWeeks,
  formatDashboardDate,
  weekMonthLabel,
  type ContributionCell,
} from "./dashboard"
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

type MovementLists = {
  latest: DashboardLatest[]
  contribution: Contribution
}

function formatCardDate(value: string) {
  const [year, month, day] = value.split("-")
  return `${year}/${Number(month)}/${Number(day)}`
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
            <LatestList rows={movements.data.latest} />
            <ContributionCalendar contribution={movements.data.contribution} onSelectYear={setYear} />
          </>
        ) : null}
      </div>
    </div>
  )
}

function LatestList({ rows }: { rows: DashboardLatest[] }) {
  return (
    <section className="dashboard-latest">
      <h2 className="dashboard-heading">最新情報</h2>
      {rows.length === 0 ? <p className="dashboard-empty auth-page__lead">記録はまだありません。</p> : (
        <ul className="history-cards">
          {rows.map((row) => (
            <li key={row.id}>
              <div className="history-card__body">
                <p className="history-card__line">
                  <span className="history-card__date">{formatCardDate(row.occurred_on)}</span>
                  <span className="history-card__kind">{cardKind(row)}</span>
                </p>
                <p className="history-card__line">
                  <span className="history-card__item">{row.item_name}</span>
                  <span className="history-card__quantity">
                    {row.quantity}
                    {row.unit}
                  </span>
                </p>
              </div>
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
                <th>物品</th>
                <th>数量</th>
                <th>残り</th>
                <th>保管場所</th>
                <th>職員</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{formatDashboardDate(row.occurred_on)}</td>
                  <td>{dashboardKind(row)}</td>
                  <td>{row.item_name}</td>
                  <td>
                    {row.quantity}
                    {row.unit}
                  </td>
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

