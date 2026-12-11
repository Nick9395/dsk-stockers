import type { FormEvent } from "react"
import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate, useParams } from "react-router"
import { api, type NamedRecord } from "../../lib/api"
import { ErrorList } from "../auth/LoginPage"
import { reportActionError, useFlash } from "../shell/flash"
import { usePageHeader } from "../shell/pageHeader"
import { MasterFrame } from "./MasterFrame"
import type { NameMaster } from "./nameMasters"

export function NameFormPage({ master }: { master: NameMaster }) {
  return (
    <MasterFrame>
      {() => <NameForm master={master} />}
    </MasterFrame>
  )
}

function NameForm({ master }: { master: NameMaster }) {
  const { recordId } = useParams()
  const isNew = recordId === undefined
  usePageHeader(isNew ? master.newTitle : master.editTitle)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const existing = useQuery({
    queryKey: [master.record, recordId],
    queryFn: () => api<Record<NameMaster["record"], NamedRecord>>(`${master.apiPath}/${recordId}`),
    enabled: !isNew,
    retry: false,
  })
  const [name, setName] = useState<string | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const { show, dismiss } = useFlash()
  const shownName = name ?? (isNew ? "" : (existing.data?.[master.record].name ?? ""))

  if (!isNew && existing.isPending) {
    return (
      <div className="auth-page">
        <p className="auth-page__lead">読み込み中</p>
      </div>
    )
  }

  if (!isNew && (existing.isError || !existing.data)) {
    return (
      <div className="auth-page">
        <div className="auth-page__panel">
          <p className="auth-page__lead">{master.missing}</p>
          <p className="auth-page__links">
            <Link to={master.path}>{master.title}へもどる</Link>
          </p>
        </div>
      </div>
    )
  }

  async function save(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      if (isNew) {
        await api(master.apiPath, { method: "POST", body: { name: shownName } })
      } else {
        await api(`${master.apiPath}/${recordId}`, { method: "PATCH", body: { name: shownName } })
      }
      await queryClient.invalidateQueries({ queryKey: [master.collection] })
      show("保存しました", "create")
      navigate(master.path)
    } catch (error) {
      reportActionError(error, "保存できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  async function remove() {
    if (!window.confirm("この名前を削除します。過去の記録には残ります。")) return
    setErrors([])
    dismiss()
    try {
      await api(`${master.apiPath}/${recordId}`, { method: "DELETE" })
      await queryClient.invalidateQueries({ queryKey: [master.collection] })
      show("削除しました", "delete")
      navigate(master.path)
    } catch (error) {
      reportActionError(error, "削除できませんでした。もう一度お試しください。", setErrors, show, true)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel">
        {master.note ? <p className="auth-page__lead">{master.note}</p> : null}
        <ErrorList errors={errors} />
        <form className="auth-form" onSubmit={save}>
          <label>
            {master.field}
            <input value={shownName} onChange={(event) => setName(event.target.value)} required />
          </label>
          <button className="auth-form__submit" type="submit" disabled={submitting}>
            保存
          </button>
        </form>
        {isNew ? null : (
          <button className="auth-form__secondary" type="button" onClick={() => void remove()}>
            削除
          </button>
        )}
        <p className="auth-page__links">
          <Link to={master.path}>{master.title}へもどる</Link>
        </p>
      </div>
    </div>
  )
}
