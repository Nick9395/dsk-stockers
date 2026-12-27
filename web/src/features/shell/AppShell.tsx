import { useEffect, useRef, useState } from "react"
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ApiError, api, type CurrentUser } from "../../lib/api"
import { clearDrafts } from "../masters/draft"
import { ScannerProvider } from "../barcode/ScannerProvider"
import { useFlash } from "./flash"
import { HintTip } from "./HintTip"
import { PageHeaderProvider, useHeaderSearch, usePageHeaderState } from "./pageHeader"
import { workLinks } from "./workLinks"
import "../auth/auth.css"
import "./shell.css"

const masterPaths = ["/masters", "/items", "/storage-locations", "/departments", "/purposes", "/staff-members", "/tax-rates"]

function isCurrent(to: string, pathname: string) {
  if (to === "/masters") {
    return masterPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`))
  }
  if (to === "/accounts") return pathname === "/accounts" || pathname.startsWith("/accounts/")
  return pathname === to
}

function WorkNav({ links, placement }: { links: ReturnType<typeof workLinks>; placement: "side" | "bottom" }) {
  const { pathname } = useLocation()
  return (
    <nav className={placement === "side" ? "work-nav work-nav--side" : "work-nav work-nav--bottom"} aria-label="作業">
      {links.map((link) => {
        const current = isCurrent(link.to, pathname)
        return (
          <NavLink
            key={link.to}
            to={link.to}
            className={current ? "is-current" : undefined}
            aria-current={current ? "page" : undefined}
          >
            <link.Icon />
            <span>{link.label}</span>
          </NavLink>
        )
      })}
    </nav>
  )
}

export function AppShell() {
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

  if (me.isError || !me.data) {
    return <Navigate to="/login" replace />
  }

  const user = me.data.user

  return (
    <PageHeaderProvider>
      <Shell user={user} />
    </PageHeaderProvider>
  )
}

const menuItemClass =
  "bg-white px-3 py-2 text-left text-sm text-heading no-underline hover:bg-heading hover:text-white"

function Shell({ user }: { user: CurrentUser["user"] }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const menuRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const { show } = useFlash()
  const header = usePageHeaderState()
  const search = useHeaderSearch()
  const links = workLinks(user.role)
  const accountName = user.display_name || user.login_id || user.email

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [open])

  async function logout() {
    try {
      await api("/session", { method: "DELETE" })
    } catch (error) {
      const message = error instanceof ApiError ? error.errors[0] : undefined
      show(message || "ログアウトできませんでした。もう一度お試しください。", "failure")
      return
    }
    clearDrafts(user)
    queryClient.removeQueries({ queryKey: ["me"] })
    show("ログアウトしました", "create")
    navigate("/")
  }

  return (
    <ScannerProvider>
    <div className="app-shell">
      <header className={header.searchLabel ? "app-top app-top--with-search" : "app-top"}>
        <div className={`app-top__account relative max-w-[40%] ${open ? "z-30" : "z-10"}`} ref={menuRef}>
          <button
            type="button"
            className="max-w-full cursor-pointer truncate border-0 bg-white px-2 py-1 text-left text-sm text-heading hover:bg-heading hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-heading"
            aria-expanded={open}
            aria-haspopup="menu"
            onClick={() => setOpen((value) => !value)}
          >
            {accountName}
          </button>
          {open ? (
            <div role="menu" className="absolute top-full left-0 z-30 flex min-w-48 flex-col border border-heading bg-white">
              <NavLink className={menuItemClass} role="menuitem" to="/home" onClick={() => setOpen(false)}>
                ダッシュボード
              </NavLink>
              <NavLink className={menuItemClass} role="menuitem" to="/account" onClick={() => setOpen(false)}>
                アカウント設定
              </NavLink>
              <button className={menuItemClass} role="menuitem" type="button" onClick={() => void logout()}>
                ログアウト
              </button>
            </div>
          ) : null}
        </div>
        {header.title ? (
          <div className="app-top__center">
            <div className="app-top__label">
              <div className="flex min-w-0 items-center gap-1.5">
                <h1 className="truncate text-base font-semibold tracking-wide text-heading">{header.title}</h1>
                {header.hint ? (
                  <span className="pointer-events-auto shrink-0">
                    <HintTip text={header.hint} />
                  </span>
                ) : null}
              </div>
              {header.count ? <p className="shrink-0 text-base text-heading">{header.count}</p> : null}
              {search.label ? (
                <input
                  className="field-compact app-top__search"
                  aria-label={search.label}
                  placeholder="🔍 検索"
                  value={search.query}
                  onChange={(event) => search.setQuery(event.target.value)}
                />
              ) : null}
            </div>
          </div>
        ) : null}
      </header>
      <div className="app-body">
        <WorkNav links={links} placement="side" />
        <main className="app-main">
          <Outlet />
        </main>
      </div>
      <WorkNav links={links} placement="bottom" />
    </div>
    </ScannerProvider>
  )
}
