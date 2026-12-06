import { useQuery } from "@tanstack/react-query"
import { Link, Navigate } from "react-router"
import { usePageHeader } from "../shell/pageHeader"
import { api, type CurrentUser, type Movement } from "../../lib/api"
import "../shell/shell.css"

type MovementLists = {
  inbound: Movement[]
  outbound: Movement[]
}

const kindLabel = {
  inbound: "入庫",
  outbound: "出庫",
  warehouse_return: "倉庫へもどす",
} as const

const troubleLabel = {
  shortage: "不足",
  damage: "破損",
  wrong_delivery: "誤納品",
} as const

function formatDate(value: string) {
  const [year, month, day] = value.split("-")
  return `${year}年${Number(month)}月${Number(day)}日`
}

export function HomePage() {
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<CurrentUser>("/me"),
    retry: false,
  })
  usePageHeader("ダッシュボード")
  const movements = useQuery({
    queryKey: ["movements"],
    queryFn: () => api<MovementLists>("/movements"),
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
      <div className="auth-page__panel auth-page__panel--wide">
        <p className="auth-page__meta">
          <Link to="/history">履歴</Link>
        </p>
        {movements.isPending ? <p className="auth-page__lead">読み込み中</p> : null}
        {movements.isError ? <p className="auth-page__lead">履歴を読み込めませんでした。</p> : null}
        {movements.data ? (
          <>
            <section>
              <h2 className="auth-form__heading">入庫</h2>
              <p className="auth-page__meta">会社全体の入庫です。新しい順に表示します。</p>
              <HistoryList rows={movements.data.inbound} />
            </section>
            <section>
              <h2 className="auth-form__heading">出庫</h2>
              <p className="auth-page__meta">会社全体の出庫と倉庫へもどすです。新しい順に表示します。</p>
              <HistoryList rows={movements.data.outbound} />
            </section>
          </>
        ) : null}
      </div>
    </div>
  )
}

function HistoryList({ rows }: { rows: Movement[] }) {
  if (rows.length === 0) return <p className="auth-page__lead">記録はまだありません。</p>
  return (
    <ul className="history-list">
      {rows.map((row) => (
        <li key={row.id}>
          <strong>
            {formatDate(row.occurred_on)} {kindLabel[row.kind]} {row.item_name}
          </strong>
          <span>
            {row.quantity} {row.unit}
          </span>
          <span>{row.storage_location_name}</span>
          {row.department_name ? <span>{row.department_name}</span> : null}
          {row.kind === "outbound" ? <span>{row.purpose_name ?? "未区分"}</span> : null}
          <span>{row.tax_included_amount.toLocaleString("ja-JP")}円</span>
          {row.staff_member_name ? <span>{row.staff_member_name}</span> : null}
          {row.supplier_name ? <span>{row.supplier_name}</span> : null}
          {row.trouble_reason ? <span>{troubleLabel[row.trouble_reason]}</span> : null}
        </li>
      ))}
    </ul>
  )
}
