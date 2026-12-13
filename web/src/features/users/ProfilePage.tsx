import type { FormEvent } from "react"
import { useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, Navigate } from "react-router"
import { api, type CurrentUser } from "../../lib/api"
import { ErrorList } from "../auth/LoginPage"
import { reportActionError, useFlash } from "../shell/flash"
import { usePageHeader } from "../shell/pageHeader"
import { shortButtonClass, toggleButtonClass } from "./actionButtons"
import { DepartmentStaffSection } from "./DepartmentStaffSection"
import "../auth/auth.css"
import "../shell/shell.css"

export function ProfilePage() {
  const queryClient = useQueryClient()
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<CurrentUser>("/me"),
    retry: false,
  })
  const [displayName, setDisplayName] = useState<string | null>(null)
  const [currentPassword, setCurrentPassword] = useState("")
  const [password, setPassword] = useState("")
  const [passwordConfirmation, setPasswordConfirmation] = useState("")
  const [errors, setErrors] = useState<string[]>([])
  const [passwordErrors, setPasswordErrors] = useState<string[]>([])
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const { show, dismiss } = useFlash()
  usePageHeader("アカウント設定")
  useEffect(() => {
    if (!passwordOpen) return
    const heading = document.getElementById("password-change-title")
    const form = document.getElementById("password-change-form")
    if (!heading || !form) return
    const frame = window.requestAnimationFrame(() => {
      const headerHeight = 48
      const headingTop = heading.getBoundingClientRect().top + window.scrollY
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight
      const shortfall = Math.ceil(headingTop - headerHeight - maxScroll)
      if (shortfall > 0) form.style.marginBottom = `${shortfall}px`
      if (typeof heading.scrollIntoView === "function") heading.scrollIntoView({ block: "start" })
    })
    return () => {
      window.cancelAnimationFrame(frame)
      form.style.marginBottom = ""
    }
  }, [passwordOpen])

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

  const user = me.data.user
  const shownName = displayName ?? user.display_name ?? ""

  async function saveName(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      const data = await api<CurrentUser>("/profile", {
        method: "PATCH",
        body: { display_name: shownName },
      })
      queryClient.setQueryData(["me"], data)
      setDisplayName(null)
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
    setPasswordErrors([])
    dismiss()
    try {
      const data = await api<CurrentUser>("/profile", {
        method: "PATCH",
        body: {
          current_password: currentPassword,
          password,
          password_confirmation: passwordConfirmation,
        },
      })
      queryClient.setQueryData(["me"], data)
      setCurrentPassword("")
      setPassword("")
      setPasswordConfirmation("")
      setPasswordOpen(false)
      show("パスワードを変更しました。", "create")
    } catch (error) {
      reportActionError(error, "パスワードを変更できませんでした。もう一度お試しください。", setPasswordErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--settings">
        <p className="auth-page__email">{user.login_id || user.email}</p>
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
        {passwordOpen ? null : (
          <div className="mt-7 flex justify-center">
            <button
              className={toggleButtonClass}
              type="button"
              aria-expanded={false}
              aria-controls="password-change-form"
              onClick={() => setPasswordOpen(true)}
            >
              ＋ パスワード変更
            </button>
          </div>
        )}
        <form
          id="password-change-form"
          className={passwordOpen ? "auth-form account-issue is-open" : "auth-form account-issue"}
          aria-labelledby="password-change-title"
          onSubmit={savePassword}
        >
          <h2 id="password-change-title" className="auth-form__heading account-issue__heading">
            パスワード変更
          </h2>
          <ErrorList errors={passwordErrors} />
          <label>
            現在のパスワード
            <input
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
            />
          </label>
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
              変更する
            </button>
            <button
              className={toggleButtonClass}
              type="button"
              aria-expanded={true}
              aria-controls="password-change-form"
              onClick={() => setPasswordOpen(false)}
            >
              パスワード変更を閉じる
            </button>
          </div>
        </form>
        <DepartmentStaffSection
          user={user}
          buttonClass={shortButtonClass}
          toggleClass={toggleButtonClass}
          dashboard={
            <Link className={shortButtonClass} to="/home">
              ダッシュボード
            </Link>
          }
        />
      </div>
    </div>
  )
}
