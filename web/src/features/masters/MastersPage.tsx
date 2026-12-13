import { Link } from "react-router"
import { usePageHeader } from "../shell/pageHeader"
import { MasterFooterLink } from "./MasterActions"
import { MasterFrame } from "./MasterFrame"

const links = [
  { to: "/items", label: "物品" },
  { to: "/storage-locations", label: "保管場所" },
  { to: "/departments", label: "部署" },
  { to: "/purposes", label: "用途" },
  { to: "/staff-members", label: "職員" },
  { to: "/tax-rates", label: "税率" },
]

export function MastersPage() {
  usePageHeader("登録")
  return (
    <MasterFrame>
      {() => (
        <div className="auth-page">
          <div className="auth-page__panel">
            <p className="auth-page__lead">登録するマスタを選んでください。</p>
            <ul className="account-list">
              {links.map((link) => (
                <li key={link.to}>
                  <Link to={link.to}>{link.label}</Link>
                </li>
              ))}
            </ul>
            <MasterFooterLink className="w-40" to="/home">
              ダッシュボード
            </MasterFooterLink>
          </div>
        </div>
      )}
    </MasterFrame>
  )
}
