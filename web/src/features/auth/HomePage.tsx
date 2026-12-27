import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { useEffect, useLayoutEffect, useRef, useState } from "react"
import { Link, Navigate, useNavigate } from "react-router"
import { usePageHeader } from "../shell/pageHeader"
import { api, type CurrentUser, type HistoryEntry, type ItemRequest, type MovementKind, type TroubleReason } from "../../lib/api"
import { displayBarcode } from "../barcode/display"
import { noticeDate, requestNoticeText } from "../requests/labels"
import { useFlash } from "../shell/flash"
import { canMaintainMasters, canRecordInbound } from "../users/labels"
import { inboundDraftFromShortage, writeMovementDraft } from "../masters/draft"
import { todayInTokyo } from "../../lib/tokyoDate"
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
  barcode: string | null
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
  const [openedRequestId, setOpenedRequestId] = useState<number | null>(null)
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
  const requests = useQuery({
    queryKey: ["item-requests"],
    queryFn: () => api<{ item_requests: ItemRequest[] }>("/item_requests"),
    enabled: me.data !== undefined,
    retry: false,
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
        {movements.isPending || requests.isPending ? <p className="auth-page__lead">読み込み中</p> : null}
        {movements.isError ? <p className="auth-page__lead">履歴を読み込めませんでした。</p> : null}
        {requests.isError ? <p className="auth-page__lead">依頼を読み込めませんでした。</p> : null}
        {movements.data ? (
          <>
            <ShortageList
              rows={movements.data.shortages}
              requests={requests.data?.item_requests ?? []}
              recorder={me.data.user.role === "recorder"}
              canOpenInbound={canRecordInbound(me.data.user.role)}
              user={me.data.user}
              onOpenRequest={setOpenedRequestId}
            />
            <LatestList rows={movements.data.latest} onOpen={setOpenedId} />
            <ContributionCalendar contribution={movements.data.contribution} onSelectYear={setYear} />
            {openedId !== null ? <DashboardDetail id={openedId} onClose={() => setOpenedId(null)} /> : null}
            {openedRequestId !== null ? (
              <RequestDetail
                id={openedRequestId}
                staff={canMaintainMasters(me.data.user.role)}
                onClose={() => setOpenedRequestId(null)}
              />
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  )
}

function shortageText(row: Shortage) {
  return `${row.item_name}　${row.storage_location_name}　残り${row.quantity}${row.unit}　発注点${row.reorder_point}${row.unit}`
}

function ShortageList({
  rows,
  requests,
  recorder,
  canOpenInbound,
  user,
  onOpenRequest,
}: {
  rows: Shortage[]
  requests: ItemRequest[]
  recorder: boolean
  canOpenInbound: boolean
  user: CurrentUser["user"]
  onOpenRequest: (id: number) => void
}) {
  const navigate = useNavigate()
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

  function openInbound(row: Shortage) {
    writeMovementDraft(user, "inbound", inboundDraftFromShortage(row, todayInTokyo()))
    navigate("/inbound")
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
      {requests.length > 0 ? (
        <ul className="dashboard-shortage__list">
          {requests.map((request) => (
            <li key={`request-${request.id}`}>
              <button type="button" className="dashboard-request" onClick={() => onOpenRequest(request.id)}>
                {requestNoticeText(request, recorder)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {rows.length === 0 ? (
        <p className="dashboard-shortage__empty">発注点を下回った在庫はありません。</p>
      ) : (
        <ul className="dashboard-shortage__list">
          {rows.map((row) => (
            <li key={shortageKey(row)} className="dashboard-shortage__line">
              {canOpenInbound ? (
                <button type="button" className="dashboard-shortage__open" onClick={() => openInbound(row)}>
                  {shortageText(row)}
                </button>
              ) : (
                shortageText(row)
              )}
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

function RequestDetail({
  id,
  staff,
  onClose,
}: {
  id: number
  staff: boolean
  onClose: () => void
}) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { show } = useFlash()
  const query = useQuery({
    queryKey: ["item-request", id],
    queryFn: () => api<{ item_request: ItemRequest }>(`/item_requests/${id}`),
    retry: false,
  })
  const request = query.data?.item_request
  const withdrawing = request?.status === "withdrawing"

  async function dismissNotice() {
    try {
      await api(`/item_requests/${id}/dismiss`, { method: "POST" })
      await queryClient.invalidateQueries({ queryKey: ["item-requests"] })
      onClose()
    } catch {
      show("通知を削除できませんでした。もう一度お試しください。", "failure")
    }
  }

  async function confirmWithdrawal() {
    try {
      await api(`/item_requests/${id}/confirm_withdrawal`, { method: "POST" })
      await queryClient.invalidateQueries({ queryKey: ["item-requests"] })
      onClose()
    } catch {
      show("取り下げを確認できませんでした。もう一度お試しください。", "failure")
    }
  }

  function processRequest() {
    if (!request) return
    if (request.kind === "unregistered_item") {
      navigate(`/items/new?request=${request.id}${request.barcode ? `&barcode=${encodeURIComponent(request.barcode)}` : ""}`)
      return
    }
    if (request.kind === "registered_barcode" && request.item_id) {
      navigate(`/items/${request.item_id}?request=${request.id}${request.barcode ? `&barcode=${encodeURIComponent(request.barcode)}` : ""}`)
    }
  }

  const closeOnOutside = withdrawing && staff

  return (
    <div
      className="history-detail"
      onMouseDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (closeOnOutside) void confirmWithdrawal()
        else if (!withdrawing) onClose()
      }}
    >
      <div className="history-detail__panel" role="dialog" aria-modal="true" aria-labelledby="request-detail-title">
        <h2 id="request-detail-title" className="history-detail__title">
          依頼の詳細
        </h2>
        {query.isError || (!query.isPending && !request) ? <p className="auth-page__lead">依頼を読み込めませんでした。</p> : null}
        {query.isPending ? <p className="auth-page__lead">読み込み中</p> : null}
        {request ? (
          <dl className="history-detail__list">
            <div>
              <dt>要件</dt>
              <dd>{withdrawing ? "依頼の取り下げ" : request.kind === "other" ? "その他" : request.kind_label}</dd>
            </div>
            <div>
              <dt>日付</dt>
              <dd>{noticeDate((withdrawing ? request.withdrawal_on : request.requested_on) ?? request.requested_on)}</dd>
            </div>
            <div>
              <dt>職員</dt>
              <dd>{request.staff_member_name ?? ""}</dd>
            </div>
            <div>
              <dt>{withdrawing ? "取り下げ理由" : "内容"}</dt>
              <dd>{withdrawing ? request.withdrawal_reason : request.body}</dd>
            </div>
            <div>
              <dt>バーコード</dt>
              <dd>{displayBarcode(request.barcode)}</dd>
            </div>
            <div>
              <dt>対象物品</dt>
              <dd>{request.item_name ?? ""}</dd>
            </div>
          </dl>
        ) : null}
        <div className="history-detail__actions">
          {staff && request && !withdrawing && request.kind !== "other" ? (
            <button className="history-detail__close" type="button" onClick={processRequest}>
              処理する
            </button>
          ) : null}
          {staff && request && !withdrawing ? (
            <button className="history-detail__close" type="button" onClick={() => void dismissNotice()}>
              通知を削除
            </button>
          ) : null}
          {staff && withdrawing ? (
            <button className="history-detail__close" type="button" onClick={() => void confirmWithdrawal()}>
              確認
            </button>
          ) : null}
          {withdrawing && staff ? null : (
            <button className="history-detail__close" type="button" onClick={onClose}>
              閉じる
            </button>
          )}
        </div>
      </div>
    </div>
  )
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

