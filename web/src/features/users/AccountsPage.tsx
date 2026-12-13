import type { FormEvent } from "react"
import { useEffect, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, Navigate } from "react-router"
import QRCode from "qrcode"
import { api, type Account, type CurrentUser } from "../../lib/api"
import { ErrorList } from "../auth/LoginPage"
import { reportActionError, useFlash } from "../shell/flash"
import { HintTip } from "../shell/HintTip"
import { usePageHeader } from "../shell/pageHeader"
import { shortButtonClass, toggleButtonClass } from "./actionButtons"
import { roleLabel } from "./labels"
import "../auth/auth.css"

type AccountList = {
  accounts: Account[]
  limit: number
  active_count: number
  login_url: string
}

export function AccountsPage() {
  const queryClient = useQueryClient()
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api<CurrentUser>("/me"),
    retry: false,
  })
  const accounts = useQuery({
    queryKey: ["accounts"],
    queryFn: () => api<AccountList>("/accounts"),
    enabled: me.data?.user.role === "admin",
    retry: false,
  })
  const [role, setRole] = useState<"editor" | "recorder">("recorder")
  const [loginId, setLoginId] = useState("")
  const [displayName, setDisplayName] = useState("")
  const [password, setPassword] = useState("")
  const [passwordConfirmation, setPasswordConfirmation] = useState("")
  const [errors, setErrors] = useState<string[]>([])
  const [submitting, setSubmitting] = useState(false)
  const { show, dismiss } = useFlash()
  const [copied, setCopied] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const count = accounts.data ? `${accounts.data.active_count} / ${accounts.data.limit} 件` : null
  usePageHeader("ユーザー管理", count)
  useEffect(() => {
    if (!formOpen) return
    const heading = document.getElementById("account-issue-title")
    const end = document.getElementById("account-page-end")
    if (!heading || !end) return
    const frame = window.requestAnimationFrame(() => {
      const headerHeight = 48
      const headingTop = heading.getBoundingClientRect().top + window.scrollY
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight
      const shortfall = Math.ceil(headingTop - headerHeight - maxScroll)
      if (shortfall > 0) end.style.marginBottom = `${shortfall}px`
      if (typeof heading.scrollIntoView === "function") heading.scrollIntoView({ block: "start" })
    })
    return () => {
      window.cancelAnimationFrame(frame)
      end.style.marginBottom = ""
    }
  }, [formOpen])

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

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setErrors([])
    dismiss()
    try {
      await api("/accounts", {
        method: "POST",
        body: {
          role,
          login_id: loginId,
          display_name: displayName,
          password,
          password_confirmation: passwordConfirmation,
        },
      })
      setLoginId("")
      setDisplayName("")
      setPassword("")
      setPasswordConfirmation("")
      setErrors([])
      setFormOpen(false)
      await queryClient.invalidateQueries({ queryKey: ["accounts"] })
    } catch (error) {
      reportActionError(error, "アカウントを発行できませんでした。もう一度お試しください。", setErrors, show)
    } finally {
      setSubmitting(false)
    }
  }

  async function copyLoginUrl() {
    if (!accounts.data) return
    await navigator.clipboard.writeText(accounts.data.login_url)
    setCopied(true)
  }

  return (
    <div className="auth-page">
      <div className="auth-page__panel auth-page__panel--wide">
        {accounts.isPending ? (
          <p className="auth-page__lead">読み込み中</p>
        ) : accounts.isError || !accounts.data ? (
          <p className="auth-page__lead">アカウント一覧を読み込めませんでした。</p>
        ) : (
          <>
            <section className="account-login-link">
              <h2 className="auth-form__heading" aria-labelledby="warehouse-login-title">
                <span className="hint-heading">
                  <span id="warehouse-login-title">倉庫の端末用ログイン</span>
                  <HintTip text="このURLからログインすると会社コードの入力を省くことができます" />
                </span>
              </h2>
              <div className="account-login-link__row">
                <div className="account-login-link__pair">
                  <LoginQr url={accounts.data.login_url} />
                  <p className="account-login-link__url">{accounts.data.login_url}</p>
                </div>
                <button className="auth-form__secondary account-login-link__copy" type="button" onClick={() => void copyLoginUrl()}>
                  {copied ? "コピーしました" : "アドレスをコピー"}
                </button>
              </div>
            </section>
            <h2 className="account-directory__title">アカウント一覧</h2>
            <ul className="account-list account-directory">
              <li className="account-directory__head">
                <span>権限</span>
                <span>表示名</span>
                <span>ID</span>
              </li>
              {accounts.data.accounts.map((account) => (
                <li key={account.id}>
                  <Link to={`/accounts/${account.id}`}>
                    <span className="account-directory__role">{roleLabel[account.role]}</span>
                    <strong className="account-directory__name">
                      <span className="account-directory__narrow">{account.display_name || account.login_id || account.email}</span>
                      <span className="account-directory__wide">{account.display_name ?? ""}</span>
                    </strong>
                    <small className={account.login_id ? "account-directory__login" : "account-directory__login account-directory__login--empty"}>
                      {account.login_id ? <span className="account-directory__narrow">{account.login_id}</span> : null}
                      <span className="account-directory__wide">{account.login_id || account.email || ""}</span>
                    </small>
                  </Link>
                </li>
              ))}
            </ul>
            {formOpen ? null : (
              <div className="mt-7 flex justify-center">
                <button
                  className={toggleButtonClass}
                  type="button"
                  aria-expanded={false}
                  aria-controls="account-issue-form"
                  onClick={() => setFormOpen(true)}
                >
                  ＋ アカウント発行
                </button>
              </div>
            )}
            <form
              id="account-issue-form"
              className={formOpen ? "auth-form account-issue is-open" : "auth-form account-issue"}
              aria-labelledby="account-issue-title"
              onSubmit={submit}
            >
              <h2 id="account-issue-title" className="auth-form__heading account-issue__heading">
                アカウント発行
              </h2>
              <ErrorList errors={errors} />
              <label>
                役割
                <select value={role} onChange={(event) => setRole(event.target.value as "editor" | "recorder")}>
                  <option value="recorder">記録者</option>
                  <option value="editor">担当者</option>
                </select>
              </label>
              <label>
                アカウントID
                <input
                  autoCapitalize="none"
                  value={loginId}
                  onChange={(event) => setLoginId(event.target.value)}
                  required
                />
              </label>
              <label>
                表示名（任意）
                <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} />
              </label>
              <label>
                初期パスワード
                <input
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </label>
              <label>
                初期パスワード（確認）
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
                  発行する
                </button>
                <button
                  className={toggleButtonClass}
                  type="button"
                  aria-expanded={true}
                  aria-controls="account-issue-form"
                  onClick={() => setFormOpen(false)}
                >
                  アカウント発行を閉じる
                </button>
              </div>
            </form>
            <div id="account-page-end" className="mt-7 flex justify-center">
              <Link className={shortButtonClass} to="/home">
                ダッシュボード
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function LoginQr({ url }: { url: string }) {
  const [src, setSrc] = useState("")

  useEffect(() => {
    let active = true
    void QRCode.toDataURL(url, { margin: 1, width: 240 }).then((value) => {
      if (active) setSrc(value)
    })
    return () => {
      active = false
    }
  }, [url])

  if (!src) return null
  return <img className="account-login-link__qr" src={src} alt="倉庫の端末用ログインのQRコード" />
}
