import type { FormEvent } from "react"
import { useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, Navigate, useNavigate, useParams } from "react-router"
import { api, type Account, type CurrentUser, type NamedRecord } from "../../lib/api"
import { ErrorList } from "../auth/LoginPage"
import { reportActionError, useFlash } from "../shell/flash"
import { usePageHeader } from "../shell/pageHeader"
import { shortButtonClass } from "./actionButtons"
import { roleLabel } from "./labels"
import "../auth/auth.css"
import "../shell/shell.css"

export function AccountEditPage() {
  const { accountId } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<CurrentUser>("/me"),
    retry: false,
  })
  const account = useQuery({
    queryKey: ["account", accountId],
    queryFn: () => api<{ account: Account }>(`/accounts/${accountId}`),
    enabled: me.data?.user.role === "admin" && accountId !== undefined,
    retry: false,
  })
  const departments = useQuery({
    queryKey: ["departments"],
    queryFn: () => api<{ departments: NamedRecord[] }>("/departments"),
    enabled: me.data?.user.role === "admin",
    retry: false,
  })
  const [displayName, setDisplayName] = useState<string | null>(null)
  const [departmentIds, setDepartmentIds] = useState<number[] | null>(null)
  const [password, setPassword] = useState("")
  const [passwordConfirmation, setPasswordConfirmation] = useState("")
  const [issuedPassword, setIssuedPassword] = useState("")
  const [errors, setErrors] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const { show, dismiss } = useFlash()
  usePageHeader(account.data ? roleLabel[account.data.account.role] : "")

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

  if (me.data.user.role !== "admin") {
    return <Navigate to="/home" replace />
  }

  if (account.isPending) {
    return (
      <div className="auth-page">
        <p className="auth-page__lead">読み込み中</p>
      </div>
    )
  }

  if (account.isError || !account.data) {
    return <Navigate to="/accounts" replace />
  }

  const current = account.data.account
  const shownName = displayName ?? current.display_name ?? ""
  const selectedDepartments = departmentIds ?? current.department_ids
  const isAdmin = current.role === "admin"

  async function saveName(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      const data = await api<{ account: Account }>(`/accounts/${current.id}`, {
        method: "PATCH",
        body: { display_name: shownName },
      })
      queryClient.setQueryData(["account", accountId], data)
      setDisplayName(null)
      await queryClient.invalidateQueries({ queryKey: ["accounts"] })
      show("表示名を保存しました。", "create")
    } catch (error) {
      reportActionError(error, "表示名を保存できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setErrors([])
    dismiss()
    setIssuedPassword("")
    try {
      await api(`/accounts/${current.id}`, {
        method: "PATCH",
        body: { password, password_confirmation: passwordConfirmation },
      })
      setIssuedPassword(password)
      setPassword("")
      setPasswordConfirmation("")
    } catch (error) {
      reportActionError(error, "パスワードを変更できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  async function saveDepartments(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setErrors([])
    dismiss()
    setIssuedPassword("")
    try {
      const data = await api<{ account: Account }>(`/accounts/${current.id}`, {
        method: "PATCH",
        body: { department_ids: selectedDepartments },
      })
      queryClient.setQueryData(["account", accountId], data)
      setDepartmentIds(null)
      show("所属部署を保存しました。", "create")
    } catch (error) {
      reportActionError(error, "所属部署を保存できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  function toggleDepartment(id: number) {
    const next = selectedDepartments.includes(id)
      ? selectedDepartments.filter((currentId) => currentId !== id)
      : [...selectedDepartments, id]
    setDepartmentIds(next)
  }

  async function remove() {
    if (!window.confirm("このアカウントを削除します。ログインできなくなります。")) return
    setErrors([])
    dismiss()
    try {
      await api(`/accounts/${current.id}`, { method: "DELETE" })
      await queryClient.invalidateQueries({ queryKey: ["accounts"] })
      show("削除しました", "delete")
      navigate("/accounts")
    } catch (error) {
      reportActionError(error, "アカウントを削除できませんでした。もう一度お試しください。", setErrors, show, true)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel">
        <p className="auth-page__email">{current.login_id || current.email}</p>
        <ErrorList errors={errors} />
        <form className="auth-form" onSubmit={saveName}>
          <label>
            表示名（任意）
            <input value={shownName} onChange={(event) => setDisplayName(event.target.value)} />
          </label>
          <button className={shortButtonClass} type="submit" disabled={submitting}>
            表示名を保存
          </button>
        </form>
        {isAdmin ? (
          <p className="auth-page__lead">契約者のパスワードは、ログイン中の本人が変更します。</p>
        ) : (
          <form className="auth-form" onSubmit={savePassword}>
            <h2 className="auth-form__heading">パスワードを上書き</h2>
            <label>
              新しいパスワード
              <input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
            </label>
            <label>
              新しいパスワード（確認）
              <input
                type="password"
                autoComplete="new-password"
                value={passwordConfirmation}
                onChange={(event) => setPasswordConfirmation(event.target.value)}
                required
              />
            </label>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button className={shortButtonClass} type="submit" disabled={submitting}>
                上書き保存
              </button>
              <button className={shortButtonClass} type="button" onClick={() => void remove()}>
                削除
              </button>
            </div>
          </form>
        )}
        {issuedPassword ? (
          <p className="account-issued-password" role="status">
            新しいパスワードは {issuedPassword} です。この画面を離れると再表示できません。
          </p>
        ) : null}
        <form className="auth-form" onSubmit={(event) => void saveDepartments(event)}>
          <h2 className="auth-form__heading">所属部署</h2>
          {departments.isPending ? <p className="auth-page__lead">読み込み中</p> : null}
          {departments.data && departments.data.departments.length === 0 ? (
            <p className="auth-page__lead">部署はまだありません。登録から部署を作ってください。</p>
          ) : null}
          <div className="choice-list">
            {departments.data?.departments.map((department) => (
              <label key={department.id}>
                <input
                  type="checkbox"
                  checked={selectedDepartments.includes(department.id)}
                  onChange={() => toggleDepartment(department.id)}
                />
                {department.name}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button className={shortButtonClass} type="submit" disabled={submitting || !departments.data}>
              所属部署を保存
            </button>
            <Link className={shortButtonClass} to="/accounts">
              もどる
            </Link>
          </div>
        </form>
      </div>
    </div>
  )
}
