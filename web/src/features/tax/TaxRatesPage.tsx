import type { FormEvent } from "react"
import { useState } from "react"
import { Link } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api, type TaxRateNameGroup } from "../../lib/api"
import { formatDisplayDate, todayInTokyo } from "../../lib/tokyoDate"
import { DateField } from "../forms/DateField"
import { ErrorList } from "../auth/LoginPage"
import { masterButtonClass } from "../masters/MasterActions"
import { MasterFrame } from "../masters/MasterFrame"
import { reportActionError, useFlash } from "../shell/flash"
import { usePageHeader } from "../shell/pageHeader"
import { shortButtonClass, toggleButtonClass } from "../users/actionButtons"

const hintText = "名称と適用開始日で税率を登録します。同じ名称で適用開始日が違う行は、記録日以前でいちばん新しい行が使われます。"

const fieldClass =
  "min-h-12 border border-heading bg-white px-3 text-base text-heading focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-heading"
const labelClass = "flex min-w-40 flex-col gap-2 text-sm text-heading"

export function TaxRatesPage() {
  return (
    <MasterFrame>
      {() => <TaxRateList />}
    </MasterFrame>
  )
}

function TaxRateList() {
  const queryClient = useQueryClient()
  const rates = useQuery({
    queryKey: ["tax-rate-names"],
    queryFn: () => api<{ tax_rate_names: TaxRateNameGroup[] }>("/tax_rate_names"),
    retry: false,
  })
  usePageHeader("税率", null, hintText)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState("")
  const [rate, setRate] = useState("")
  const [effectiveOn, setEffectiveOn] = useState(todayInTokyo)
  const [errors, setErrors] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const { show, dismiss } = useFlash()
  const rows = rates.data ? flatRates(rates.data.tax_rate_names) : []

  function closeForm() {
    setAdding(false)
    setName("")
    setRate("")
    setEffectiveOn(todayInTokyo())
    setErrors([])
  }

  async function add(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      await api("/tax_rates", { method: "POST", body: { name, rate, effective_on: effectiveOn } })
      await queryClient.invalidateQueries({ queryKey: ["tax-rate-names"] })
      await queryClient.invalidateQueries({ queryKey: ["tax-quote"] })
      await queryClient.invalidateQueries({ queryKey: ["items"] })
      closeForm()
      show("保存しました", "create")
    } catch (error) {
      reportActionError(error, "税率を保存できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--wide">
        {rates.isPending ? <p className="auth-page__lead">読み込み中</p> : null}
        {rates.isError ? <p className="auth-page__lead">税率を読み込めませんでした。</p> : null}
        {rates.data && rows.length === 0 ? <p className="auth-page__lead">税率はまだありません。</p> : null}
        {rates.data && rows.length > 0 ? (
          <table className="tax-rate-table">
            <thead>
              <tr>
                <th>名称</th>
                <th>税率</th>
                <th>適用開始日</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link to={`/tax-rates/${row.id}`}>{row.name}</Link>
                  </td>
                  <td>{row.rate}%</td>
                  <td>{formatDisplayDate(row.effective_on)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {rates.data && !adding ? (
            <button className={toggleButtonClass} type="button" onClick={() => setAdding(true)}>
              ＋ 税率を追加
            </button>
          ) : null}
          <Link className={masterButtonClass} to="/masters">
            もどる
          </Link>
        </div>
        {adding ? (
          <form className="mx-auto mt-6 flex w-full max-w-[400px] flex-col gap-4 border border-heading p-4" onSubmit={(event) => void add(event)}>
            <ErrorList errors={errors} />
            <label className={labelClass}>
              名称
              <input className={fieldClass} maxLength={50} value={name} onChange={(event) => setName(event.target.value)} required />
            </label>
            <label className={labelClass}>
              税率（%）
              <input className={fieldClass} inputMode="numeric" value={rate} onChange={(event) => setRate(event.target.value)} required />
            </label>
            <label className={labelClass}>
              適用開始日
              <DateField value={effectiveOn} onChange={setEffectiveOn} />
            </label>
            <div className="-mx-4 flex flex-nowrap items-center justify-center gap-3">
              <button className={shortButtonClass} type="submit" disabled={submitting}>
                登録
              </button>
              <button className={toggleButtonClass} type="button" disabled={submitting} onClick={closeForm}>
                閉じる
              </button>
            </div>
          </form>
        ) : null}
      </div>
    </div>
  )
}

function flatRates(groups: TaxRateNameGroup[]) {
  return groups.flatMap((group) =>
    group.rates.map((row) => ({
      id: row.id,
      nameId: group.id,
      name: group.name,
      rate: row.rate,
      effective_on: row.effective_on,
    })),
  )
}

